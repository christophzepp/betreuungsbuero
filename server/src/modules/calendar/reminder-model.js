'use strict';

const { getHolidays } = require('feiertagejs');
const REGIONS = ['BUND','BW','BY','BE','BB','HB','HH','HE','MV','NI','NW','RP','SL','SN','ST','SH','TH','AUGSBURG'];
const DEFAULTS = { workdays: [1,2,3,4,5], region: 'BUND', closed: [], opened: [] };
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
function fail(message, status = 400) { throw Object.assign(new Error(message), { status }); }
function isDay(day) {
  if (typeof day !== 'string' || !/^[1-9]\d{3}-\d\d-\d\d$/.test(day)) return false;
  const date = new Date(day + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0,10) === day;
}
function shift(day, n) {
  if (!isDay(day)) fail('Bitte ein gültiges Datum eingeben.');
  const d = new Date(day + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0,10);
}
function localNow(now, timeZone) {
  const parts = new Intl.DateTimeFormat('sv-SE', { timeZone, hourCycle:'h23',
    year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit' }).formatToParts(now);
  const component = key => parts.find(part => part.type === key).value;
  return { day:[component('year'),component('month'),component('day')].join('-'),
    time:component('hour') + ':' + component('minute') };
}
function normalizeFields(fr) {
  const own = key => Object.hasOwn(fr, key);
  for (const key of ['officeDeadline','critical']) {
    if (own(key) && typeof fr[key] !== 'boolean') fail('Bitte die Fristmarkierungen prüfen.');
  }
  const responsibleUserId = fr.responsibleUserId ?? null;
  if (responsibleUserId !== null && (!Number.isSafeInteger(responsibleUserId) || responsibleUserId < 1)) {
    fail('Bitte eine gültige Zuständigkeit auswählen.');
  }
  const days = own('warningDays') ? fr.warningDays : [7,1,0];
  if (!Array.isArray(days) || !days.length || days.length > 15 ||
      days.some(n => !Number.isInteger(n) || n < 0 || n > 365) || new Set(days).size !== days.length) {
    fail('Bitte 1 bis 15 verschiedene Vorläufe zwischen 0 und 365 Tagen eingeben.');
  }
  const warningTime = own('warningTime') ? fr.warningTime : '08:00';
  if (typeof warningTime !== 'string' || !TIME.test(warningTime)) fail('Die Warnzeit ist ungültig.');
  return { warningDays:[...days].sort((a,b) => b-a), warningTime,
    officeDeadline:fr.officeDeadline === true, critical:fr.critical === true, responsibleUserId };
}
function normalizeOffice(input) {
  if (!input || !Array.isArray(input.workdays) || !input.workdays.length || input.workdays.length > 7 ||
      input.workdays.some(n => !Number.isInteger(n) || n < 1 || n > 7)) fail('Mindestens einen Büroarbeitstag auswählen.');
  if (!REGIONS.includes(input.region)) fail('Bitte die Feiertagsregion wählen.');
  const dates = rows => {
    if (!Array.isArray(rows) || rows.length > 366 || !rows.every(isDay)) fail('Bis zu 366 gültige Ausnahmetage eingeben.');
    return [...new Set(rows)].sort();
  };
  const closed = dates(input.closed ?? []), opened = dates(input.opened ?? []);
  if (opened.some(day => closed.includes(day))) fail('Ein Tag kann nicht gleichzeitig geschlossen und geöffnet sein.');
  return { workdays:[...new Set(input.workdays)].sort(), region:input.region, closed, opened };
}
function officeCalendar(input = DEFAULTS) {
  const office = normalizeOffice(input), cache = new Map(), closed = new Set(office.closed), opened = new Set(office.opened);
  return day => {
    if (opened.has(day)) return true;
    if (closed.has(day) || !office.workdays.includes(new Date(day+'T00:00:00Z').getUTCDay() || 7)) return false;
    const year = +day.slice(0,4);
    if (!cache.has(year)) cache.set(year, new Set(getHolidays(year,office.region).map(h => h.dateString)));
    return !cache.get(year).has(day);
  };
}
// Reine Kalenderdaten. Die Uhrzeit der Frist selbst wird weder gesetzt noch verschoben.
// Parallel anfallende Warnungen pro Frist und Zeitpunkt werden zusammengefasst.
function schedule(fr, working, today) {
  if (fr.status === 'erledigt' || !isDay(fr.dueDate)) return [];
  const legacy = fr.calendarPlan !== 1 && !Array.isArray(fr.warningDays);
  const lead = Number(fr.remindDays);
  const { warningDays, warningTime } = normalizeFields(legacy ? {
    warningDays: Number.isInteger(lead) && lead > 0 && lead <= 365 ? [lead,0] : [0]
  } : fr);
  const times = new Map();
  function add(day,kind,originalDay = day) {
    if (!times.has(day)) times.set(day,{day, time:warningTime, reasons:[]});
    times.get(day).reasons.push({kind,originalDay});
  }
  for (const n of warningDays) {
    const original = shift(fr.dueDate,-n);
    add(original,n===0?'due':'advance');
    if (n>0 && !legacy && !working(original)) {
      let day = shift(original,-1);
      while (!working(day)) day = shift(day,-1);
      add(day,'workday',original);
    }
  }
  if (today >= fr.dueDate && !times.has(today)) add(today,today===fr.dueDate?'due':'overdue');
  return [...times.values()].sort((a,b)=>a.day.localeCompare(b.day));
}
module.exports = { DEFAULTS, REGIONS, fail, isDay, shift, localNow, normalizeFields, normalizeOffice, officeCalendar, schedule };
