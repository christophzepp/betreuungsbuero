'use strict';

const { resolveAccounts } = require('./bank-account-review');
const reference = /^B[BR][A-Z0-9]{1,33}$/;
const dayMs = 86400000;
function day(value) {
  if (!/^\d{4}-\d\d-\d\d$/.test(value)) return NaN;
  const ms = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0,10) === value ? ms / dayMs : NaN;
}
function timestamp(value) {
  return /^\d{4}-\d\d-\d\d (?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(value) &&
    Number.isFinite(day(value.slice(0,10)));
}
function add(map, key, order) {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(order);
}
const tuple = (payer, payee, cents) => JSON.stringify([payer, payee, cents]);

function evidence(tx) {
  const tokens = new Set();
  for (const word of tx.purpose.split(/[\s:+=]+/)) if (reference.test(word)) tokens.add(word);
  let raw = {}, valid = true;
  try {
    if (tx.raw_json) raw = JSON.parse(tx.raw_json);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw Error();
    for (const key of ['endToEndId','endtoendid','end_to_end_id','kundenref']) {
      if (!Object.hasOwn(raw,key)) continue;
      const value = raw[key];
      if (typeof value !== 'string') valid = false;
      else if (value && value !== 'NOTPROVIDED') tokens.add(value);
    }
  } catch { valid = false; }
  return { tokens, raw, valid };
}

function strong(order, tx, proof, link, gateway, validIban, hash) {
  const id = order.hibiscus_auftrag_id;
  if (!link?.verified || link.caseId !== order.case_id || !order.id.trim() || !tx.id.trim() ||
      !id.trim() || id !== id.trim() || id.startsWith('S:') || /sammel|fehler|fehlgeschlagen/i.test(order.status_detail) ||
      !order.approved_by || !timestamp(order.approved_at) || order.approved_at > order.submitted_at ||
      !timestamp(order.submitted_at) || !order.empfaenger_name.trim() || !order.zweck.trim() ||
      !Number.isSafeInteger(order.betrag_cents) || order.betrag_cents <= 0 || order.betrag_cents > 5000000 ||
      !reference.test(order.end_to_end_id) || !proof.valid || proof.tokens.size !== 1 ||
      !proof.tokens.has(order.end_to_end_id)) return false;
  const booked = day(tx.booking_date), start = day(order.submitted_at.slice(0,10));
  if (!(booked >= start && booked <= start + 14) || !Number.isFinite(day(tx.value_date)) ||
      (order.termin && !(booked >= day(order.termin))) || booked > Math.floor(Date.now() / dayMs) ||
      order.konto_iban !== tx.account_iban || order.empfaenger_iban !== tx.counterparty_iban ||
      !validIban(tx.account_iban) || !validIban(tx.counterparty_iban) || tx.currency !== 'EUR' ||
      tx.amount !== -(order.betrag_cents / 100) || tx.connection_id !== gateway) return false;
  if (tx.hibiscus_id) {
    if (!/^[1-9]\d*$/.test(tx.hibiscus_id) || tx.dedupe_hash !== 'hx:' + tx.hibiscus_id) return false;
  } else {
    const expected = hash({accountIban: tx.account_iban, datum: tx.booking_date, betrag: tx.amount,
      zweck: tx.purpose, gegenName: tx.counterparty});
    if (tx.dedupe_hash.split('#')[0] !== expected ||
        !/^[a-f0-9]{64}(?:#(?:[2-9]|[1-9]\d+))?$/.test(tx.dedupe_hash)) return false;
  }
  const fields = { kontoId:link.provider, hibiscusId:tx.hibiscus_id, gegenIban:tx.counterparty_iban,
    counterparty_iban:tx.counterparty_iban, datum:tx.booking_date, booking_date:tx.booking_date,
    zweck:tx.purpose, purpose:tx.purpose, currency:'EUR', betrag:tx.amount, amount:tx.amount };
  return Object.entries(fields).every(([key,v]) => !Object.hasOwn(proof.raw,key) || proof.raw[key] === v);
}

// Resolve all claims against one database snapshot before making any change.
// Closed orders and weak overlaps still reserve a booking, but cannot settle one.
function matchSubmittedOrders(db, gateway, normalize, ibanValid, hash) {
  if (!db.prepare("SELECT 1 FROM bank_payment_orders WHERE status='eingereicht'").get()) return;
  db.transaction(() => {
    const resolve = resolveAccounts(db,gateway,normalize);
    const refs = new Map(), ids = new Map(), amounts = new Map(), reserved = new Set(), pending = [];
    for (const order of db.prepare(`SELECT id,case_id,konto_iban,empfaenger_iban,empfaenger_name,
        betrag_cents,zweck,termin,end_to_end_id,status,status_detail,hibiscus_auftrag_id,
        matched_tx_id,approved_by,approved_at,submitted_at FROM bank_payment_orders`).iterate()) {
      if (typeof order.id !== 'string' || !order.id.trim()) return;
      if (order.matched_tx_id) reserved.add(order.matched_tx_id);
      if (order.end_to_end_id) add(refs, order.end_to_end_id, order);
      if (order.hibiscus_auftrag_id) add(ids, order.hibiscus_auftrag_id, order);
      if (order.status === 'eingereicht' && !order.matched_tx_id) pending.push(order);
      if (!timestamp(order.submitted_at)) continue;
      const start = day(order.submitted_at.slice(0,10));
      for (const payee of new Set([normalize(order.empfaenger_iban), ''])) {
        const key = tuple(normalize(order.konto_iban),payee,order.betrag_cents);
        if (!amounts.has(key)) amounts.set(key,new Map());
        add(amounts.get(key),start,order);
      }
    }
    if (!pending.length) return;
    const duplicateProvider = new Set(db.prepare(`SELECT hibiscus_id FROM bank_transactions
        WHERE hibiscus_id<>'' GROUP BY hibiscus_id HAVING count(*)>1`).pluck().all());
    const candidates = new Map();
    const duplicateKeys = db.prepare('SELECT 1 FROM json_each(?) GROUP BY key HAVING count(*)>1');
    const validIban = iban => iban === normalize(iban) && ibanValid(iban);
    let edges = 0;
    for (const tx of db.prepare(`SELECT id,connection_id,account_iban,booking_date,value_date,amount,
        currency,counterparty,counterparty_iban,purpose,dedupe_hash,hibiscus_id,raw_json FROM bank_transactions`).iterate()) {
      if (typeof tx.id !== 'string' || !tx.id.trim() || typeof tx.purpose !== 'string') return;
      const proof = evidence(tx), claims = new Set();
      for (const token of proof.tokens) {
        for (const claimant of refs.get(token) || []) {
          if (++edges > 200000) return;
          claims.add(claimant);
        }
      }
      const cents = Math.round(-tx.amount * 100), booked = day(tx.booking_date);
      if (cents > 0 && tx.amount === -(cents / 100)) {
        const key = tuple(normalize(tx.account_iban),normalize(tx.counterparty_iban),cents);
        const days = amounts.get(key);
        if (days) {
          for (let offset=0; offset<=14; offset++) {
            for (const claimant of days.get(booked-offset) || []) {
              if (++edges > 200000) return;
              claims.add(claimant);
            }
          }
        }
      }
      for (const order of claims) {
        order.hits = (order.hits || 0) + 1;
        if (order.status !== 'eingereicht' || order.matched_tx_id || order.hits > 1 || claims.size > 1 ||
            reserved.has(tx.id) || refs.get(order.end_to_end_id)?.length !== 1 ||
            ids.get(order.hibiscus_auftrag_id)?.length !== 1) continue;
        if (!duplicateProvider.has(tx.hibiscus_id) &&
            strong(order,tx,proof,resolve(order.konto_iban),gateway,validIban,hash) &&
            (!tx.raw_json || !duplicateKeys.get(tx.raw_json))) {
          order.candidate = tx.id;
          candidates.set(tx.dedupe_hash,order);
        }
      }
    }
    if (!candidates.size) return;
    for (const key of db.prepare("SELECT bank_tx_hash FROM finance_transactions WHERE bank_tx_hash<>''").pluck().iterate()) {
      if (candidates.has(key)) candidates.get(key).candidate = null;
    }
    const update = db.prepare(`UPDATE bank_payment_orders SET status='ausgefuehrt', matched_tx_id=?,
      status_detail='Im Kontoumsatz wiedergefunden.', updated_at=datetime('now')
      WHERE id=? AND status='eingereicht' AND matched_tx_id=''
      AND NOT EXISTS (SELECT 1 FROM bank_payment_orders WHERE matched_tx_id=?)`);
    for (const order of pending) {
      if (order.hits === 1 && order.candidate) update.run(order.candidate,order.id,order.candidate);
    }
  }).immediate();
}

module.exports = { matchSubmittedOrders };
