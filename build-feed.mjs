// Сборщик YML-фида Ривьера-Авто из карточек сайта riviera-cars.ru (NetCat CMS).
// По образцу kaidzendao/feed/build-feed.mjs: тянем og:title/og:description/og:image/og:url
// из server-side HTML каждой карточки. Каталожный API сайта (/api/cars) сейчас лежит (403/500),
// но og-метатеги отдаются сервером — их и берём.
// ЦЕНЫ НЕТ: цену рендерит JS из лежащего API. Для money→менеджер бота это ок —
// цену бот в чат не озвучивает (как в kaidzendao: цена шла структурно, не в текст), ведёт на менеджера.
// B24U индексирует только <name>,<description>,<price> — описание обогащаем категорией+синонимами.

import { writeFileSync } from 'node:fs';

// Ссылки взяты из RAG-индекса кабинета B24U (то, что платформа насканила).
// Мёртвые/проданные (404) отсеются автоматически в fetchPage.
const ITEMS = [
  // — СТОК ОАЭ (готовое наличие, available=true)
  { u: 'https://riviera-cars.ru/stock/uae/mitsubishi/l200/188',       cat: 'uae' },
  { u: 'https://riviera-cars.ru/stock/uae/toyota/corolla-cross/308',  cat: 'uae' },
  { u: 'https://riviera-cars.ru/stock/uae/renault/duster/265',        cat: 'uae' },
  { u: 'https://riviera-cars.ru/stock/uae/toyota/veloz/284',          cat: 'uae' },
  { u: 'https://riviera-cars.ru/stock/uae/kia/sportage/275',          cat: 'uae' },
  { u: 'https://riviera-cars.ru/stock/uae/suzuki/across/303',         cat: 'uae' },
  { u: 'https://riviera-cars.ru/stock/uae/toyota/fortuner/267',       cat: 'uae' },
  // — СТОК КИТАЙ (готовое наличие, available=true)
  { u: 'https://riviera-cars.ru/stock/china/mercedes-benz/glb/340',   cat: 'china' },
  { u: 'https://riviera-cars.ru/stock/china/honda/civic/330',         cat: 'china' },
  { u: 'https://riviera-cars.ru/stock/china/kia/kx3/329',             cat: 'china' },
  // — ЯПОНИЯ (под заказ, available=false)
  { u: 'https://riviera-cars.ru/cars/japan/toyota/hiace-van/zpoNkyHMzUmW4q', cat: 'japan' },
  { u: 'https://riviera-cars.ru/cars/japan/toyota/succeed/zYK9ot1wHCoBrL',   cat: 'japan' },
  { u: 'https://riviera-cars.ru/cars/japan/toyota/raize/zdafOcPBfGFnBM',     cat: 'japan' },
  { u: 'https://riviera-cars.ru/cars/japan/mazda/bongo-van/zaTMDCDhRapKGD',  cat: 'japan' },
  { u: 'https://riviera-cars.ru/cars/japan/nissan/serena/2f2YGLzdmkCQxK5',   cat: 'japan' },
  { u: 'https://riviera-cars.ru/cars/japan/toyota/porte/06n7pSluASziTXH',    cat: 'japan' },
  { u: 'https://riviera-cars.ru/cars/japan/toyota/prius/2eIWJJsKcCBZtwm',    cat: 'japan' },
  { u: 'https://riviera-cars.ru/cars/japan/toyota/aqua/0n0zmlfsE59PQhM',     cat: 'japan' },
  { u: 'https://riviera-cars.ru/cars/japan/honda/vezel/0n9d5Q79QBeiosL',     cat: 'japan' },
  { u: 'https://riviera-cars.ru/cars/japan/suzuki/swift/67IEYPpa5XazuF',     cat: 'japan' },
  { u: 'https://riviera-cars.ru/cars/japan/nissan/serena/01UeVdoN7eQ6Q3i',   cat: 'japan' },
  { u: 'https://riviera-cars.ru/cars/japan/toyota/raize/59s03uUN5wAllC',     cat: 'japan' },
  { u: 'https://riviera-cars.ru/cars/japan/toyota/noah/01JmFcceIvxMfsa',     cat: 'japan' },
  { u: 'https://riviera-cars.ru/cars/japan/honda/civic/01TMPnGlPKxfm6X',     cat: 'japan' },
];

const CATS = {
  uae:   { id: 1, name: 'Авто в наличии (ОАЭ)',           avail: true,  phrase: 'В наличии, сток ОАЭ, без пробега',          syn: 'в наличии, готовый автомобиль, авто из ОАЭ, сток ОАЭ' },
  china: { id: 2, name: 'Авто в наличии (Китай)',         avail: true,  phrase: 'В наличии, сток Китай, доставка в Россию',  syn: 'в наличии, готовый автомобиль, авто из Китая, сток Китай' },
  japan: { id: 3, name: 'Под заказ из Японии',            avail: false, phrase: 'Поставка под заказ, предэкспортная проверка, доставка в РФ', syn: 'авто из Японии, под заказ, японский автомобиль' },
};

const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
  .replace(/&laquo;/g, '«').replace(/&raquo;/g, '»').replace(/&mdash;/g, '—').replace(/&nbsp;/g, ' ').trim();
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const attr = (html, prop) => {
  const m = html.match(new RegExp(`<meta\\s+(?:property|name)="${prop}"\\s+content="([^"]*)"`, 'i'));
  return m ? decode(m[1]) : '';
};
const titleCase = (s) => s.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
// Срезаем слово «аукцион» (и форму «с аукциона/аукционов Японии») из текстов сайта:
// бот Ривьеры не произносит «аукцион», а og:title карточек несёт «… с аукциона Японии».
// Источник запрета — промпт/SI кабинета; здесь чистим сам носитель в RAG/карточке.
const scrubAuction = (s) => String(s || '')
  .replace(/\s*[,—-]?\s*(?:под заказ\s+)?с\s+аукцион\p{L}*\s+Японии/giu, '')
  .replace(/аукционн?ый\s+лист/giu, '')
  .replace(/аукцион\p{L}*/giu, '')
  .replace(/\s{2,}/g, ' ').replace(/\s+([,.;:])/g, '$1').trim();

const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const fetchPage = async (url) => {
  const delays = [0, 2000, 5000, 9000];
  let last = '';
  for (const d of delays) {
    if (d) await sleep(d);
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 30000); // без таймаута fetch может зависнуть навечно
    try {
      const r = await fetch(url, { headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml',
        'Accept-Language': 'ru-RU,ru;q=0.9',
      }, signal: ac.signal });
      if (r.ok) return r.text();
      last = `HTTP ${r.status}`;
    } catch (e) {
      last = e.message;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error(last);
};

const offers = [];
for (const it of ITEMS) {
  const seg = new URL(it.u).pathname.split('/').filter(Boolean); // [stock|cars, country, brand, model, id]
  const id = seg[4];
  const brand = titleCase(seg[2]);
  const model = titleCase(seg[3]);
  try {
    const html = await fetchPage(it.u);
    const ogTitle = scrubAuction(attr(html, 'og:title'));
    const ogDesc  = scrubAuction(attr(html, 'og:description'));
    const metaDesc = attr(html, 'description');
    const picture = attr(html, 'og:image');
    const url = attr(html, 'og:url') || it.u;
    const name = ogTitle || `${brand} ${model}`;
    const c = CATS[it.cat];
    // Цену в фид НЕ кладём (нет в источнике + money→менеджер). Обогащаем описание для ретрива.
    const desc = `${ogTitle || name}. ${c.name}. ${c.phrase}. Доставка в РФ, автоцентр «Ривьера Авто», Омск. `
      + `Запросы: ${brand} ${model}, ${c.syn}. Актуальную цену, комплектацию и наличие уточняйте у менеджера.`;
    offers.push({ id, name, desc: desc.replace(/\s+/g, ' ').trim(), picture, url, catId: c.id, avail: c.avail });
    console.log(`OK  ${it.cat.padEnd(5)} ${id.padEnd(16)} ${name}`);
  } catch (e) {
    console.log(`ERR ${it.cat.padEnd(5)} ${id.padEnd(16)} ${it.u}  ${e.message}`);
  }
  await sleep(1000);
}

const now = '2026-06-17T00:00:00+03:00';
const catXml = Object.values(CATS).map(c => `      <category id="${c.id}">${esc(c.name)}</category>`).join('\n');
const offXml = offers.map(o => [
  `    <offer id="${o.id}" available="${o.avail}">`,
  `      <url>${esc(o.url)}</url>`,
  `      <currencyId>RUB</currencyId>`,
  `      <categoryId>${o.catId}</categoryId>`,
  o.picture ? `      <picture>${esc(o.picture)}</picture>` : '',
  `      <vendor>Ривьера-Авто</vendor>`,
  `      <vendorCode>${esc(o.id)}</vendorCode>`,
  `      <name>${esc(o.name)}</name>`,
  `      <description>${esc(o.desc)}</description>`,
  `    </offer>`,
].filter(Boolean).join('\n')).join('\n');

const yml = `<?xml version="1.0" encoding="UTF-8"?>
<yml_catalog date="${now}">
  <shop>
    <name>Ривьера-Авто</name>
    <company>Ривьера-Авто</company>
    <url>https://riviera-cars.ru</url>
    <currencies>
      <currency id="RUB" rate="1"/>
    </currencies>
    <categories>
${catXml}
    </categories>
    <offers>
${offXml}
    </offers>
  </shop>
</yml_catalog>
`;

// last-known-good guard: если сайт недоступен и НИ один оффер не собрался — не писать
// пустой фид (он сломал бы карточки бота), оставить закоммиченный seed, выйти успешно.
if (offers.length === 0) {
  console.error('Источник недоступен: 0 офферов. Не перезаписываю riviera-feed.xml (last-known-good), выход 0.');
  process.exit(0);
}
writeFileSync(new URL('./riviera-feed.xml', import.meta.url), yml, 'utf8');
console.log(`\nИтого офферов: ${offers.length} / ${ITEMS.length}`);
console.log(`Наличие (available=true): ${offers.filter(o => o.avail).length}`);
console.log(`Под заказ (available=false): ${offers.filter(o => !o.avail).length}`);
console.log(`Без фото: ${offers.filter(o => !o.picture).map(o => o.id).join(', ') || 'нет'}`);
console.log(`Файл: riviera-feed.xml`);
