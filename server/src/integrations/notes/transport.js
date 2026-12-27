'use strict';

const dns = require('node:dns');
const http = require('node:http');
const https = require('node:https');
const ipaddr = require('ipaddr.js');

const messages = {
  INVALID_CONFIG: 'Bitte Anbieter, Basisadresse und Zugangsdaten der Notizsicherung prüfen.',
  INVALID_NOTE: 'Notiz oder Titel ist ungültig oder zu groß.',
  EXTERNAL_NOTE: 'Notiz ist im gewählten privaten Ordner nicht verfügbar.',
  UNAUTHORIZED: 'Der Notizdienst hat die Anmeldung oder den Zugriff abgelehnt.',
  CONNECTION: 'Der Notizdienst ist nicht erreichbar. Adresse, Zertifikat und Netzwerkfreigabe prüfen.',
  BAD_RESPONSE: 'Der Notizdienst hat keine vollständige, gültige Antwort geliefert.',
  CONFLICT: 'Die externe Sicherung wurde geändert, verschoben oder entfernt. Bitte die Zuordnung prüfen.',
  UNCERTAIN: 'Sicherung nicht eindeutig bestätigt. Bitte beim Anbieter prüfen, bevor eine neue Kopie angelegt wird.'
};

function fail(code, message = messages[code]) {
  throw Object.assign(new Error(message), { code });
}

function permitted(address, host) {
  let range;
  try { range = ipaddr.process(address).range(); } catch { return false; }
  if (range === 'unicast') return true;
  const allowed = (process.env.NOTE_BACKUP_LAN_HOSTS || '').toLowerCase().split(',').map(s => s.trim());
  return (range === 'private' || range === 'uniqueLocal') && allowed.includes(host);
}

function validateConfig(config) {
  const { provider, url, token, folderId = '', username, password, category } = config || {};
  const valid = value => typeof value === 'string' && value.trim() && value.length <= 2048 && !/[\x00-\x1f\x7f]/.test(value);
  if (!valid(url) || /[?#\\]/.test(url) || !/^https?:\/\/[^/]/i.test(url)) fail('INVALID_CONFIG');
  let base;
  try { base = new URL(url); } catch { fail('INVALID_CONFIG'); }
  if (base.username || base.password) fail('INVALID_CONFIG');

  if (base.protocol === 'http:') {
    // Nur der lokale Web Clipper. Auch localhost darf per DNS nie einen fremden Rechner erreichen.
    if (provider !== 'joplin' || !/^http:\/\/(?:127\.0\.0\.1|localhost|\[::1\]):411(?:8[4-9]|9[0-4])\/?$/i.test(url)) {
      fail('INVALID_CONFIG', 'HTTPS erforderlich. Nur der lokale Joplin Web Clipper darf HTTP auf Port 41184 bis 41194 verwenden.');
    }
    if (base.hostname === 'localhost') base.hostname = '127.0.0.1';
  } else {
    const host = base.hostname.replace(/^\[|\]$/g, '');
    if (host === 'localhost' || (ipaddr.isValid(host) && !permitted(host, base.host))) {
      fail('INVALID_CONFIG', 'Dieses Netzwerkziel ist für die Notizsicherung nicht freigegeben.');
    }
  }
  const root = base.href.replace(/\/+$/, '');
  if (provider === 'joplin' && valid(token) && typeof folderId === 'string' && (!folderId || /^[a-f0-9]{32}$/i.test(folderId))) {
    return { provider, url: root, token:token.trim(), folderId:folderId.toLowerCase() };
  }
  if (provider === 'nextcloud' && valid(username) && !username.includes(':') && valid(password)) {
    if (category !== undefined && !validCategory(category)) fail('INVALID_CONFIG');
    return { provider, url:root.replace(/\/index\.php$/, ''), username:username.trim(), password, category };
  }
  fail('INVALID_CONFIG');
}

// Die Notes-App normalisiert sonst Namen stillschweigend; der tatsächlich
// verwendete Ordner könnte dann ein anderer als das bestätigte Ziel sein.
function validCategory(value) {
  return typeof value === 'string' && value.length <= 512 && value.isWellFormed() &&
    !/[\x00-\x1f\x7f*|\\:"<>?]/.test(value) && value.split('/').every(part =>
      part && !part.startsWith('.') && part === part.trim() && Buffer.byteLength(part) <= 255);
}

// DNS-Adressen am tatsächlich verwendeten Socket prüfen. Kein Redirect, kein Verbindungs-Pool,
// keine fremden Antworttexte oder Token-URLs in Fehlern. IP-Literale wurden oben geprüft.
function lookupFor(target) {
  return (hostname, options, callback) => {
    dns.lookup(hostname, { ...options, all:true }, (error, records) => {
      if (error || !records?.length || records.some(r => !permitted(r.address, target.host))) {
        return callback(new Error('Netzwerkziel nicht erreichbar.'));
      }
      if (options.all) return callback(null, records);
      callback(null, records[0].address, records[0].family);
    });
  };
}

async function request(cfg, { path, method = 'GET', query = {}, body, ifMatch, missing = false, beforeWrite }) {
  const joplin = cfg.provider === 'joplin';
  const url = new URL(cfg.url + (joplin ? '' : '/index.php/apps/notes/api/v1') + path);
  const headers = { Accept:'application/json', 'Cache-Control':'no-store' };
  url.search = new URLSearchParams(query);
  if (joplin) url.searchParams.set('token', cfg.token);
  else headers.Authorization = 'Basic ' + Buffer.from(cfg.username + ':' + cfg.password).toString('base64');
  if (ifMatch) headers['If-Match'] = ifMatch;
  const data = body && Buffer.from(JSON.stringify(body));
  if (data) {
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = data.length;
    beforeWrite?.();
  }
  const client = url.protocol === 'https:' ? https : http;
  let response;
  try {
    response = await new Promise((resolve, reject) => {
      const req = client.request(url, {
        method, headers, agent:false, rejectUnauthorized:true,
        lookup:lookupFor(url), signal:AbortSignal.timeout(15_000)
      }, resolve);
      req.once('error', reject);
      req.end(data);
    });
  } catch { fail(data ? 'UNCERTAIN' : 'CONNECTION'); }
  const status = response.statusCode;
  if (status !== 200 && !(method === 'POST' && status === 201)) {
    response.destroy();
    if (status === 404 && missing) return null;
    if (status === 401 || status === 403) fail('UNAUTHORIZED');
    if ([409, 412, 423].includes(status) || (status === 404 && method === 'PUT')) fail('CONFLICT');
    if (status === 507) fail('CONNECTION', 'Der Notizdienst hat zu wenig freien Speicherplatz.');
    fail(data ? 'UNCERTAIN' : 'CONNECTION');
  }
  try {
    // Keine Teilantworten als vollständige Bestandsliste behandeln.
    if (response.headers['x-notes-chunk-cursor']) throw new Error();
    const chunks = [];
    let size = 0;
    for await (const chunk of response) {
      size += chunk.length;
      if (size > 8 * 1024 * 1024) throw new Error();
      chunks.push(chunk);
    }
    const parsed = JSON.parse(new TextDecoder('utf-8', { fatal:true }).decode(Buffer.concat(chunks)));
    if (!parsed || typeof parsed !== 'object' || parsed.error) throw new Error();
    return parsed;
  } catch {
    response.destroy();
    fail(data ? 'UNCERTAIN' : 'BAD_RESPONSE');
  }
}

module.exports = { request, validateConfig, validCategory, fail };
