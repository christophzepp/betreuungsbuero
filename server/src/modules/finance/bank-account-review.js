'use strict';

const { parseUserPermissions } = require('../../middleware/authorization');
const { darfBearbeiten } = require('../cases/case-visibility');
const { isDemoCaseId } = require('../demo/data-identities');

// A write cannot rely on first-IBAN-wins or allow a manual override to conceal
// an inaccessible second case. Rebuild under the writer lock, never cache.
function resolveAccounts(db, gateway, normalize) {
  const owners = new Map(), active = new Set(), accounts = new Map();
  const providers = new Set(), repeated = new Set();
  const ambiguous = db.prepare(`SELECT 1 FROM json_each(?) WHERE key='banks' GROUP BY key HAVING count(*)>1
    UNION ALL SELECT 1 FROM json_tree(?, '$.banks') WHERE key IN ('iban','providerKey')
    GROUP BY parent,key HAVING count(*)>1`);
  for (const row of db.prepare('SELECT id,archived,archived_at,stammdaten_json FROM cases').iterate()) {
    if (row.id && row.id.trim() === row.id && !isDemoCaseId(row.id) && row.archived === 0 && !row.archived_at) active.add(row.id);
    let data;
    try { data = JSON.parse(row.stammdaten_json); } catch { return () => null; }
    if (!data || typeof data !== 'object' || Array.isArray(data) ||
        (data.banks !== undefined && (!Array.isArray(data.banks) ||
          ambiguous.get(row.stammdaten_json,row.stammdaten_json)))) return () => null;
    for (const bank of data.banks || []) {
      if (!bank || typeof bank !== 'object' || Array.isArray(bank) ||
          (bank.iban != null && typeof bank.iban !== 'string')) return () => null;
      const iban = normalize(bank.iban);
      if (iban) owners.set(iban, owners.has(iban) ? null : { id: row.id, provider: bank.providerKey });
    }
  }
  for (const row of db.prepare(`SELECT iban,enabled,connection_id,currency,hibiscus_id,
      case_assignment_mode,manual_case_id FROM bank_accounts_discovered`).iterate()) {
    const iban = normalize(row.iban);
    if (providers.has(row.hibiscus_id)) repeated.add(row.hibiscus_id);
    providers.add(row.hibiscus_id);
    if (iban) accounts.set(iban, accounts.has(iban) ? null : row);
  }
  return iban => {
    const owner = owners.get(iban), account = accounts.get(iban);
    if (owner === null || account === null || (owner && !active.has(owner.id))) return null;
    let caseId = owner?.id ?? null;
    if (account) {
      if (account.connection_id !== gateway ||
          (account.hibiscus_id && repeated.has(account.hibiscus_id))) return null;
      if (account.case_assignment_mode === 'manual') {
        caseId = account.manual_case_id;
        if ((caseId !== null && !active.has(caseId)) || (owner && owner.id !== caseId)) return null;
      } else if (account.case_assignment_mode !== 'auto' || account.manual_case_id !== null) return null;
      if (owner?.provider && owner.provider !== 'hibiscus:' + account.hibiscus_id) return null;
    }
    const verified = !!account && account.enabled === 1 && account.currency === 'EUR' &&
      account.iban === iban && /^[1-9]\d*$/.test(account.hibiscus_id) && (!caseId || !!owner);
    return { caseId, provider: account?.hibiscus_id, verified };
  };
}

function canImport(db, session, gateway, normalize, ibans, officeOnly = false) {
  if (!session?.userId || session.mode !== 'online' || session.isDemo) return false;
  const user = db.prepare(`SELECT id,active,allow_online,is_admin,is_demo,permissions_json,
      can_view_cases,can_edit_cases,can_view_finance,can_edit_finance FROM live_users WHERE id=?`).get(session.userId);
  if (!user || user.active !== 1 || user.allow_online !== 1 || user.is_demo ||
      ![0,1].includes(user.is_admin) || !!session.isAdmin !== (user.is_admin === 1)) return false;
  // The legacy normalizer accepts any truthy value. Reject malformed grants
  // on these write paths instead of turning e.g. a string "false" into access.
  let branch;
  if (!user.is_admin) {
    try { branch = JSON.parse(user.permissions_json)?.online; } catch { return false; }
    if (!branch || !Object.hasOwn(branch,'manageBankConnections') || branch.manageBankConnections !== true ||
        db.prepare('SELECT 1 FROM json_tree(?) GROUP BY parent,key HAVING count(*)>1').get(user.permissions_json)) return false;
  }
  const permissions = parseUserPermissions(user).online;
  const has = (flag, name) => user.is_admin === 1 ||
    (Object.hasOwn(session, flag) && session[flag] === true && permissions[name] === true &&
      (!Object.hasOwn(branch, name) || branch[name] === true));
  if (!has('canManageBankConnections','manageBankConnections') || !has('canViewBankData','viewBankData') ||
      !has('canEditFinance','editFinance') || !has('canViewFinance','viewFinance')) return false;
  const resolve = resolveAccounts(db,gateway,normalize);
  return ibans.length > 0 && ibans.every(iban => {
    const link = resolve(iban);
    if (!link) return false;
    if (!link.caseId) return true;
    return !officeOnly && has('canViewCases','viewCases') && has('canEditCases','editCases') &&
      darfBearbeiten(session, link.caseId);
  });
}

module.exports = { resolveAccounts, canImport };
