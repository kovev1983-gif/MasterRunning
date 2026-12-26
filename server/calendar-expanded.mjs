import { parseHTML } from 'linkedom';
import { readFile } from 'node:fs/promises';
import { validDate } from '../src/domain/analytics.ts';

const clean = value => String(value ?? '').replace(/\s+/g, ' ').trim();
const fold = value => clean(value).toLowerCase().replaceAll('ё', 'е').replace(/[.]/g, '').replace(/[–—]/g, '-');
const txt = (element, selector) => clean(element?.querySelector(selector)?.textContent);
const uniq = values => [...new Set(values)].sort((a, b) => a - b);
const dayOf = value => validDate(String(value ?? '').slice(0, 10)) ? String(value).slice(0, 10) : null;
const pause = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));
const months = 'января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
const date = (day, month, year) => dayOf(`${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`);

// The national city dictionary is already shipped with the web application.
const cityData = JSON.parse(await readFile(new URL('../public/cities.json', import.meta.url), 'utf8')
  .catch(error => error.code === 'ENOENT' ? readFile(new URL('../dist/cities.json', import.meta.url), 'utf8') : Promise.reject(error)));
const regionAliases = new Map(), cityRegions = new Map();
function canonicalRegion(value) {
  value = clean(value);
  if (/^Ханты-Мансийский/i.test(value)) return 'ХМАО — Югра';
  if (/^Ямало-Ненецкий/i.test(value)) return 'ЯНАО';
  if (/^(?:Республика\s+)?Кабардино-Балкарская/i.test(value)) return 'Кабардино-Балкарская Республика';
  if (/^(?:Республика\s+)?Карачаево-Черкесская/i.test(value)) return 'Карачаево-Черкесская Республика';
  if (/^(?:Республика\s+)?Удмуртская/i.test(value)) return 'Удмуртская Республика';
  if (/^(?:Республика\s+)?Чувашская/i.test(value)) return 'Чувашская Республика';
  if (/^(?:Республика\s+)?Северная Осетия/i.test(value)) return 'Республика Северная Осетия — Алания';
  if (/ Респ$/.test(value)) return 'Республика ' + value.slice(0, -5);
  return value.replace(/ обл$/, ' область').replace(/ АО$/, ' автономный округ');
}
for (const [short, cities] of Object.entries(cityData)) {
  const region = canonicalRegion(short);
  for (const alias of [short, region, short.replace(/ Респ$/, ''), region.replace(/^Республика /, 'Респ ')]) regionAliases.set(fold(alias), region);
  for (const city of cities) {
    const key = fold(city);
    if (!cityRegions.has(key)) cityRegions.set(key, new Set());
    cityRegions.get(key).add(region);
  }
}
for (const [alias, region] of Object.entries({ 'ХМАО': 'ХМАО — Югра', 'Ханты-Мансийский автономный округ': 'ХМАО — Югра',
  'Ямало-Ненецкий автономный округ': 'ЯНАО', 'ЯНАО': 'ЯНАО', 'Крым': 'Республика Крым', 'РСО-Алания': 'Республика Северная Осетия — Алания',
  'Адыгея': 'Республика Адыгея', 'Москва': 'Москва', 'Санкт-Петербург': 'Санкт-Петербург' })) regionAliases.set(fold(alias), region);
export const canonicalCalendarRegion = value => regionAliases.get(fold(value)) || canonicalRegion(value);
export const calendarKind = title => /тренировк|беговая экскурсия|бегущий экскурсовод|5\s*в[её]рст|парковая пробежка/i.test(title) ? 'training' : 'race';

const foreignCountries = new Map(Object.entries({ 'армения': 'Армения', 'казахстан': 'Казахстан', 'кыргызстан': 'Кыргызстан', 'киргизия': 'Кыргызстан',
  'республика кыргызстан': 'Кыргызстан', 'беларусь': 'Беларусь', 'сербия': 'Сербия', 'турция': 'Турция', 'египет': 'Египет', 'оаэ': 'ОАЭ',
  'катар': 'Катар', 'узбекистан': 'Узбекистан', 'китай': 'Китай', 'грузия': 'Грузия', 'азербайджан': 'Азербайджан', 'монголия': 'Монголия',
  'италия': 'Италия', 'япония': 'Япония', 'таиланд': 'Таиланд', 'малайзия': 'Малайзия', 'испания': 'Испания', 'германия': 'Германия',
  'франция': 'Франция', 'греция': 'Греция', 'венгрия': 'Венгрия', 'вьетнам': 'Вьетнам', 'кипр': 'Кипр', 'остров кипр': 'Кипр',
  'чехия': 'Чехия', 'австрия': 'Австрия', 'польша': 'Польша', 'латвия': 'Латвия', 'португалия': 'Португалия', 'дания': 'Дания',
  'великобритания': 'Великобритания', 'сша': 'США', 'бразилия': 'Бразилия', 'марокко': 'Марокко', 'кения': 'Кения', 'абхазия': 'Абхазия' }));
const foreignCities = new Map(Object.entries({ 'анталья': 'Турция', 'анталия': 'Турция', 'аланья': 'Турция', 'стамбул': 'Турция',
  'белград': 'Сербия', 'доха': 'Катар', 'цовагюх': 'Армения', 'дилижан': 'Армения', 'сухум': 'Абхазия', 'каджи-сай': 'Кыргызстан',
  'костанай': 'Казахстан', 'алматы': 'Казахстан', 'астана': 'Казахстан', 'дубай': 'ОАЭ', 'шарджа': 'ОАЭ', 'шарм-эш-шейх': 'Египет',
  'шарм-эль-шейх': 'Египет', 'баку': 'Азербайджан', 'тбилиси': 'Грузия', 'ереван': 'Армения', 'бишкек': 'Кыргызстан', 'минск': 'Беларусь',
  'шанхай': 'Китай', 'неаполь': 'Италия', 'лиссабон': 'Португалия', 'варшава': 'Польша', 'прага': 'Чехия', 'берлин': 'Германия',
  'вена': 'Австрия', 'рига': 'Латвия', 'рио-де-жанейро': 'Бразилия', 'будапешт': 'Венгрия', 'копенгаген': 'Дания', 'кардифф': 'Великобритания',
  'чикаго': 'США', 'валенсия': 'Испания', 'марракеш': 'Марокко', 'рива-дель-гарда': 'Италия', 'самарканд': 'Узбекистан' }));

function locality(value) {
  return clean(value).replace(/^(?:г\.?о\.?|г\.?|город|пгт\.?|р\.?\s*п\.?|село|с\.|посёлок|поселок|пос\.?|п\.|деревня|д\.)\s+/i, '');
}
export function eventGeography(city, place, address, fallbackRegion = '') {
  const parts = [place, address].flatMap(value => clean(value).split(',')).map(clean).filter(Boolean);
  const country = foreignCountries.get(fold(city)) || foreignCities.get(fold(city)) || parts.map(part => foreignCountries.get(fold(part))).find(Boolean);
  if (country) return { country, international: true, city: clean(city) || clean(place), region: '' };
  let town = locality(city);
  const region = parts.map(part => regionAliases.get(fold(part))).find(Boolean) || fallbackRegion;
  if (!town || /^россия$/i.test(town) || regionAliases.has(fold(town)) && !cityRegions.has(fold(town))) {
    const labels = parts.filter(part => !regionAliases.has(fold(part)) && !/^\d{6}$|^россия$|^москва и московская область$/i.test(part));
    town = locality(parts.find(part => cityRegions.has(fold(locality(part)))) || labels.find(part => /^(?:г\.?|г\.?о\.?|с\.|пос\.?|пгт|р\.?\s*п\.?|д\.)\s+/i.test(part)) || labels[0] || '');
  }
  const candidates = cityRegions.get(fold(town));
  const resolved = canonicalCalendarRegion(region || (candidates?.size === 1 ? [...candidates][0] : ''));
  if (!resolved || !town) return null;
  return { country: 'Россия', international: false, city: town, region: resolved };
}

function raceTitle(title, kit) {
  return title && kit.sport(title) && !/5\s*в[её]рст|parkrun|паркран|северная ходьба|скандинавская ходьба|отмен[её]н|дата уточняется|дата предварительная|велогон|триатлон|дуатлон|лыжн|плаван|\btriathlon\b/i.test(title);
}
function newRow(source, url, title, day, geo, distances, today, kit, extra = {}) {
  return { id: kit.rowKey(source, url), source, title: clean(title).slice(0, 220), day, endDate: null, startTime: null, endTime: null,
    ...geo, kind: calendarKind(title), distances: uniq(distances), price: null, currency: null, regStatus: 'unknown', registrationUrl: null,
    organizerUrl: null, organizers: [], url, checkedAt: today, ...extra };
}

function findEvents(value) {
  if (!value || typeof value !== 'object') return null;
  if (Array.isArray(value.events) && value.events.length && value.events.every(event => typeof event.code === 'string' && Array.isArray(event.races))) return value.events;
  for (const child of Object.values(value)) {
    const found = findEvents(child);
    if (found) return found;
  }
  return null;
}

// RunList renders the complete public calendar in its page data. Parse the JSON
// frames without running the site's scripts, and only accept visibly listed cards.
function runlistEvents(doc) {
  const frames = [];
  for (const script of doc.querySelectorAll('script')) {
    const match = /^self\.__next_f\.push\((\[[\s\S]*\])\);?$/.exec(script.textContent.trim());
    if (!match) continue;
    try {
      const [type, data] = JSON.parse(match[1]);
      if (type === 1 && typeof data === 'string') frames.push(data);
    } catch { /* Ignore unrelated or incomplete frames. */ }
  }
  for (const frame of frames.join('').split('\n')) {
    if (!frame.includes('"events":[')) continue;
    try {
      const events = findEvents(JSON.parse(frame.slice(frame.indexOf(':') + 1)));
      if (events) return events;
    } catch { /* The previous snapshot remains available if the format changes. */ }
  }
  throw Error('Не найден публичный список RunList');
}

const slotExcluded = /лист ожидания|waitlist|пакет спортсмен|пакет сопровожда|подарочн|сертификат|перенос слота|передача слота|доставка|онлайн|\bonline\b|все этапы|пакет зрителя/i;
const correctedDistances = {
  SevanUtraArmeniya: { 'Севан Ультра': 200000 },
  cyprusultratrail: { 'Кипр Ультра 350': 350000 },
  khuvsgul2027: { 'Хубсугул Ультра': 360000, '100 миль Хубсугула': 160000 },
};
function slotMetres(event, slot, kit) {
  const observed = correctedDistances[event.code]?.[clean(slot.name)];
  if (observed) return observed;
  const named = kit.dms(slot.name);
  if (named.length === 1) return named[0];
  const distance = Math.round(Number(slot.distanceKm) * 1000);
  return Number.isFinite(distance) && distance > 0 && distance <= 2000000 ? distance : null;
}

export function readRunlist(html, origin, today, kit) {
  const doc = parseHTML(html).document;
  const visible = new Set([...doc.querySelectorAll('a[href^="/event/"]')].map(a => a.getAttribute('href')));
  const events = runlistEvents(doc), rows = [];
  for (const event of events) {
    const path = '/event/' + event.code, title = clean(event.titleFull || event.title);
    if (!visible.has(path) || !/^\/event\/[\w%-]+$/.test(path) || !raceTitle(title, kit) || /^тур\s+на|^беговой тур|^беговая экспедиция|^серия superhalfs|абонемент|тренировочный тур|беговой кемп/i.test(title)) continue;
    const url = kit.safe(path, origin), link = kit.safe(event.link, origin);
    if (!url || !kit.ruReg(link) || !kit.registrationLink(link, url)) continue;
    const geo = eventGeography(event.city, event.place, event.address, kit.regionOf(event.city));
    if (!geo) continue;
    const slots = event.races.filter(slot => ['road', 'trail'].includes(slot.type) && !slotExcluded.test(clean(slot.name)) && slotMetres(event, slot, kit));
    const dated = slots.map(slot => dayOf(slot.date)).filter(Boolean).sort();
    const begin = dayOf(event.beginDate), end = dayOf(event.endDate);
    const festival = ['SevanUtraArmeniya', 'khuvsgul2027', 'cyprusultratrail'].includes(event.code);
    const day = festival ? begin : dated[0] || begin;
    if (!day || day < today || !slots.length) continue;
    const active = slots.filter(slot => slot.registrationOpen === true && Number(slot.registrationDateState) === 2 &&
      (!dayOf(slot.registrationOpenDate) || dayOf(slot.registrationOpenDate) <= today) && (!dayOf(slot.registrationCloseDate) || dayOf(slot.registrationCloseDate) >= today));
    const fees = active.map(slot => typeof slot.price === 'number' && Number.isFinite(slot.price) && slot.price >= 0 ? slot.price : null).filter(fee => fee !== null);
    if (geo.international && (!active.length || !fees.length)) continue;
    const upcoming = slots.some(slot => Number(slot.registrationDateState) === 1 || dayOf(slot.registrationOpenDate) > today);
    const status = active.length ? 'open' : upcoming ? 'unknown' : 'closed';
    const lastDay = event.code === 'morocco' ? dated.at(-1) : end;
    const endDate = lastDay && lastDay > day && (Date.parse(lastDay) - Date.parse(day)) / 86400000 <= 14 ? lastDay : null;
    const distances = slots.map(slot => slotMetres(event, slot, kit)).filter(Boolean);
    if (event.code === 'SevanUtraArmeniya') { geo.city = 'Цовагюх'; geo.region = 'Гехаркуникская область'; }
    if (event.code === 'khuvsgul2027') geo.city = 'Озеро Хубсугул';
    if (event.code === 'cyprusultratrail') geo.city = 'Кипр';
    rows.push(newRow('runlist', url, title, day, geo, distances, today, kit, {
      endDate, price: fees.length ? Math.min(...fees) : null, currency: fees.length ? 'RUB' : null,
      regStatus: status, registrationUrl: status === 'open' ? link : null, organizerUrl: status === 'open' ? null : link,
      organizers: kit.organizerNames(event.organizer),
    }));
  }
  if (!rows.length) throw Error('Не найдено подтверждённых забегов RunList');
  return Object.assign(rows, { partial: events.length !== visible.size });
}

function structured(doc, type) {
  for (const tag of doc.querySelectorAll('script[type="application/ld+json"]')) {
    try { const value = JSON.parse(tag.textContent); if (value['@type'] === type) return value; } catch { /* Skip unrelated schema markup. */ }
  }
  return null;
}
export function radarRegions(html, origin, kit) {
  const doc = parseHTML(html).document;
  const items = structured(doc, 'CollectionPage')?.mainEntity?.itemListElement;
  if (!Array.isArray(items)) throw Error('Не найден каталог регионов RunRadar');
  return items.flatMap(item => {
    const url = kit.safe(item.url, origin), region = canonicalCalendarRegion(item.name);
    return url && region && new URL(url).origin === origin && /^\/regions\/[a-z0-9-]+$/.test(new URL(url).pathname) ? [{url, region}] : [];
  });
}
function russianDay(value, today) {
  const match = /(?:^|\s)(\d{1,2})\s+([а-яё]+)(?:\s+(20\d\d))?$/i.exec(clean(value));
  if (!match) return null;
  const month = months.indexOf(match[2].toLowerCase()) + 1;
  return month ? date(match[1], month, match[3] || today.slice(0, 4)) : null;
}
function cardStatus(text) {
  if (/регистрация закрыта|регистрация завершена|мест нет|слотов нет|sold out/i.test(text)) return 'closed';
  if (/регистрация открыта|есть слоты/i.test(text)) return 'open';
  return 'unknown';
}
export function readRadarPage(html, url, region, today, kit) {
  const doc = parseHTML(html).document, current = new URL(url), rows = [];
  const table = new Map([...doc.querySelectorAll('table tr')].flatMap(tr => {
    const td = [...tr.querySelectorAll('td')], href = td[1]?.querySelector('a[href]')?.getAttribute('href');
    return href ? [[href, { day: russianDay(td[0].textContent, today), city: clean(td[2]?.textContent), distances: kit.dms(td[3]?.textContent), status: cardStatus(clean(td[4]?.textContent)) }]] : [];
  }));
  for (const article of doc.querySelectorAll('article[data-testid="race-card"]')) {
    const anchor = article.querySelector('a[data-slot="race-card-link"]'), href = anchor?.getAttribute('href');
    const link = kit.safe(href, url), title = clean(anchor?.textContent);
    if (!link || new URL(link).origin !== current.origin || !/^\/races\/[a-z0-9-]+$/.test(new URL(link).pathname) || !raceTitle(title, kit)) continue;
    const heading = txt(article.parentElement?.parentElement, '[data-slot="race-date-group-header"] h2'), listed = table.get(href);
    const day = listed?.day || russianDay(heading, today);
    const pin = article.querySelector('svg.lucide-map-pin')?.parentElement;
    const city = listed?.city || txt(pin, 'span');
    if (!day || day < today || !city) continue;
    const distances = listed?.distances?.length ? listed.distances : [...article.querySelectorAll('[data-slot="distance-chip"]')].flatMap(chip => kit.dms(chip.textContent));
    const status = listed?.status !== 'unknown' && listed?.status ? listed.status : cardStatus(clean(article.textContent));
    const row = newRow('runradar', link, title, day, {country:'Россия',international:false,region,city}, distances, today, kit, {regStatus: status});
    rows.push({ row, platform: clean(pin?.parentElement?.lastElementChild?.textContent) });
  }
  const index = Number(current.searchParams.get('page') || 1);
  const next = [...doc.querySelectorAll('a[href*="page="]')].map(a => kit.safe(a.getAttribute('href'), url)).find(href => {
    if (!href) return false;
    const candidate = new URL(href);
    return candidate.origin === current.origin && candidate.pathname === current.pathname && Number(candidate.searchParams.get('page')) === index + 1;
  });
  return { rows, next: next || null, listed: doc.querySelectorAll('article[data-testid="race-card"]').length };
}

export function enrichRadar(row, html, kit) {
  const doc = parseHTML(html).document, event = structured(doc,'SportsEvent');
  if (/Cancelled|Postponed/i.test(event?.eventStatus || '')) return null;
  if (!event || !event.name) return row;
  const heading = doc.querySelector('h1'), primary = heading?.parentElement;
  const distances = [...(primary?.querySelectorAll('[data-slot="distance-chip"]') || [])].flatMap(chip => kit.dms(chip.textContent));
  const anchor = [...doc.querySelectorAll('a[href]')].find(a => /^(?:Открыть страницу события|Регистрация|Зарегистрироваться)$/i.test(clean(a.textContent)) && kit.ruReg(kit.safe(a.getAttribute('href'), row.url)));
  const link = kit.safe(anchor?.getAttribute('href'), row.url);
  return {...row, distances: distances.length ? uniq([...row.distances,...distances]) : row.distances,
    registrationUrl: link && kit.registrationLink(link,row.url) && row.regStatus !== 'closed' ? link : row.registrationUrl};
}

export async function gatherRadar(origin, page, today, kit) {
  const regions = radarRegions(await page(origin + '/regions'), origin, kit), all = new Map();
  let partial = false, limited = false;
  if (!regions.length) throw Error('Нет доступных регионов RunRadar');
  for (const {url, region} of regions) {
    const seen = new Set(); let next = url;
    while (next && !seen.has(next) && seen.size < 30) {
      seen.add(next); await pause(450);
      try {
        const result = readRadarPage(await page(next), next, region, today, kit);
        if (!result.listed) { partial = true; break; }
        for (const item of result.rows) all.set(item.row.id, item);
        next = result.next;
      } catch (error) { partial = true; limited = error.status === 429; break; }
    }
    if (next && seen.size >= 30) partial = true;
    if (limited) break;
  }
  if (!all.size) throw Error('Нет будущих забегов RunRadar');
  // Price-bearing RussiaRunning starts come from RunList. Follow the other
  // registration platforms where the regional cards publish a source link.
  const targets = [...all.values()].filter(item => /MyRace|REGPLACE|Toplist|Orgeo|Grom|Time4Sport/i.test(item.platform)).slice(0, 140);
  if (!limited) for (const item of targets) {
    await pause(450);
    try {
      const enriched = enrichRadar(item.row, await page(item.row.url), kit);
      if (enriched) item.row = enriched;
      else all.delete(item.row.id);
    }
    catch (error) { partial = true; if (error.status === 429) break; }
  }
  return Object.assign([...all.values()].map(item => item.row), {partial});
}

function russianRange(value, today) {
  const text = clean(value), last = /(?:^|\s)(\d{1,2})\s+([а-яё]+)(?:\s+(20\d\d))?$/i.exec(text);
  if (!last) return {day:null,endDate:null};
  const endDate = russianDay(text,today);
  const prefix = text.slice(0,last.index).trim();
  const first = /^(\d{1,2})(?:\s+([а-яё]+))?\s*[–—-]$/i.exec(prefix);
  if (!first) return {day:endDate,endDate:null};
  const month = months.indexOf((first[2] || last[2]).toLowerCase()) + 1;
  return {day:date(first[1],month,last[3] || today.slice(0,4)),endDate};
}
const priceRub = value => {
  const result = /^([\d\s]+)(?:[,.](\d{1,2}))?\s*(?:₽|руб\.?|RUB)$/i.exec(clean(value));
  return result ? Number(result[1].replace(/\s/g, '') + '.' + (result[2] || '0')) : null;
};

export function readMountain(html, origin, today, kit) {
  const doc = parseHTML(html).document, rows = [];
  for (const card of doc.querySelectorAll('article.cal-item')) {
    const title = txt(card,'.cal-item__title'), url = kit.safe(card.querySelector('.cal-item__title')?.getAttribute('href'),origin);
    if (!url || new URL(url).origin !== origin || !/^\/events\/[a-z0-9-]+\/20\d\d(?:-\d+)?\/$/.test(new URL(url).pathname) || !raceTitle(title,kit) || /отмен[её]н|дата уточняется/i.test(clean(card.textContent))) continue;
    const range = /^(\d\d?)\.(\d\d?)(?:\s*[–—-]\s*(\d\d?)\.(\d\d?))?$/.exec(txt(card,'.cal-item__day'));
    if (!range) continue;
    let parent = card.parentElement, year = '';
    while (parent && !year) { year = /20\d\d/.exec(txt(parent,'.cal-month__head'))?.[0] || ''; if (!year) parent = parent.parentElement; }
    if (!year) year = /\/(20\d\d)(?:-\d+)?\/$/.exec(new URL(url).pathname)?.[1];
    const day = date(range[1],range[2],year), endDate = range[3] ? date(range[3],range[4],Number(range[4]) < Number(range[2]) ? Number(year)+1 : year) : null;
    const place = txt(card,'.cal-item__place'), parts = place.split(',').map(clean), fallback = parts.map(part=>regionAliases.get(fold(part))).find(Boolean) || kit.regionOf(parts[1],place);
    const geo = eventGeography('',place,place,fallback);
    // International listings need a current rouble price and a confirmed
    // registration. Their official registration cards are handled separately.
    if (!day || day < today || !geo || geo.international) continue;
    const distances = [...card.querySelectorAll('.cal-distance__params')].flatMap(el => kit.dms(el.textContent));
    if (!distances.length) continue;
    const signUp = kit.safe(card.querySelector('a.cal-btn--apply[href]')?.getAttribute('href'),origin);
    const site = kit.safe(card.querySelector('a[title="Сайт гонки"]')?.getAttribute('href'),origin);
    const direct = signUp && kit.registrationLink(signUp,url);
    rows.push(newRow('mountain',url,title,day,geo,distances,today,kit,{endDate,regStatus:direct?'open':'unknown',registrationUrl:direct?signUp:null,organizerUrl:site || null}));
  }
  return rows;
}

export async function gatherMountain(origin, page, today, kit) {
  const results = new Map(); let partial = false;
  for (const path of ['/events/','/events/ultratrail/','/events/100-miles/','/events/vertical-kilometer/','/events/backyard/']) {
    try { for (const row of readMountain(await page(origin+path),origin,today,kit)) results.set(row.id,row); }
    catch (error) { partial = true; if (error.status === 429) break; }
    await pause(800);
  }
  if (!results.size) throw Error('Нет опубликованных трейлов Mountain Race');
  return Object.assign([...results.values()],{partial});
}

export function readTrailOne(html, url, official, today, kit) {
  const doc = parseHTML(html).document, header = doc.querySelector('.event-header');
  const title = txt(header,'.heading-huge'), city = txt(header,'.mt-5 .text-strong'), country = txt(header,'.mt-5 .text-muted');
  const {day,endDate} = russianRange(txt(header,'a.text-large'),today);
  const registration = header?.querySelector('a[href^="/checkout/start/"]');
  if (!day || day < today || !registration || !/^Кыргызстан Trail-1$/i.test(title) || !/кыргызстан/i.test(country) || !city) return null;
  const slots = [...doc.querySelectorAll('.event-details .event-details-amount')].map(el=>({name:clean(el.firstElementChild?.textContent),value:clean(el.lastElementChild?.textContent)}));
  const prices = slots.map(slot=>priceRub(slot.value)).filter(value=>value!==null);
  const distances = slots.filter(slot=>priceRub(slot.value)!==null).flatMap(slot=>kit.dms(slot.name));
  if (!prices.length || !distances.length) return null;
  return newRow('trailone',official,title,day,{country:'Кыргызстан',international:true,region:'Иссык-Кульская область',city},distances,today,kit,
    {endDate,price:Math.min(...prices),currency:'RUB',regStatus:'open',registrationUrl:url,organizerUrl:official,organizers:['Trail-1']});
}

export async function gatherTrailOne(origin, page, today, kit) {
  const official = origin + '/2027', doc = parseHTML(await page(official)).document;
  const ticket = [...doc.querySelectorAll('a[href]')].map(a=>kit.safe(a.getAttribute('href'),official)).find(link=>link && /^https:\/\/myrace\.info\/events\/\d+$/.test(link));
  if (!ticket) throw Error('Регистрация Trail-1 не опубликована');
  const row = readTrailOne(await page(ticket),ticket,official,today,kit);
  if (!row) throw Error('Нет подтверждения открытой регистрации Trail-1');
  return [row];
}

export function readSportsauce(html, url, today, kit) {
  const doc = parseHTML(html).document, hero = doc.querySelector('.start-hero__text');
  const title = txt(hero,'.start-hero__title'), sport = txt(hero,'.start-hero__eyebrow');
  if (!/^бег$/i.test(sport) || !raceTitle(title,kit) || /^онлайн/i.test(title)) return null;
  const meta = [...hero.querySelectorAll('.start-hero__meta li span')].map(el=>clean(el.textContent)).filter(Boolean);
  const {day,endDate} = russianRange(meta[0],today);
  if (!day || day < today || !meta[1]) return null;
  const place = meta[1], geo = eventGeography('',place,place,'Новосибирская область');
  if (!geo || geo.international || /адрес не указан/i.test(place)) return null;
  const cards = [...doc.querySelectorAll('article.dc')], fees = [], distances = [];
  for (const card of cards) {
    distances.push(...kit.dms(txt(card,'.dc__name')),...kit.dms(txt(card,'.dc__title')));
    const fee = priceRub(txt(card,'.dc__price'));
    if (fee !== null && [...card.querySelectorAll('button')].some(button=>/зарегистрироваться/i.test(clean(button.textContent)) && !button.hasAttribute('disabled'))) fees.push(fee);
  }
  const status = cardStatus(txt(hero,'.ui-badge'));
  return newRow('sportsauce',url,title,day,geo,distances,today,kit,{endDate,price:status==='open'&&fees.length?Math.min(...fees):null,
    currency:status==='open'&&fees.length?'RUB':null,regStatus:status,registrationUrl:status==='open'?url:null,organizerUrl:url,organizers:kit.organizerNames(meta[2])});
}

export async function gatherSportsauce(origin, page, today, kit) {
  const doc = parseHTML(await page(origin+'/starts')).document, urls = new Set([origin+'/starts/domashnij-ultra-trejl-2027']);
  const hints = new Map();
  for (const card of doc.querySelectorAll('.start-card')) {
    if (txt(card,'.start-card__sport') !== 'Бег' || /^онлайн/i.test(txt(card,'.start-card__title'))) continue;
    const href = kit.safe(card.querySelector('a.start-card__link')?.getAttribute('href'),origin);
    if (href && new URL(href).origin === origin && /^\/starts\/[a-z0-9-]+$/.test(new URL(href).pathname)) {
      urls.add(href); hints.set(href,[...card.querySelectorAll('.start-card__dist-name')].flatMap(el=>kit.dms(el.textContent)));
    }
  }
  const rows = []; let partial = false;
  for (const url of urls) {
    try { const row = readSportsauce(await page(url),url,today,kit); if (row) rows.push({...row,distances:uniq([...row.distances,...(hints.get(url)||[])])}); }
    catch (error) { partial = true; if (error.status===429) break; }
    await pause(800);
  }
  if (!rows.length) throw Error('Нет будущих беговых стартов СпортСоюза');
  return Object.assign(rows,{partial});
}
