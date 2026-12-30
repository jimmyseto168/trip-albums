// 匯入電子機票 PDF。檔案只在瀏覽器裡讀取，不會上傳或保存；姓名和票號也不會取用。
const MONTHS = 'JAN FEB MAR APR MAY JUN JUL AUG SEP OCT NOV DEC'.split(' ');
const AIRLINES = {JX: '星宇航空', CI: '中華航空', BR: '長榮航空', IT: '台灣虎航', AE: '華信航空', B7: '立榮航空', JL: '日本航空', NH: '全日空', MM: '樂桃航空', GK: '捷星日本', ZG: 'ZIPAIR', KE: '大韓航空', OZ: '韓亞航空', '7C': '濟州航空', LJ: '真航空', TW: '德威航空', BX: '釜山航空', CX: '國泰航空', UO: '香港快運', HX: '香港航空', NX: '澳門航空', SQ: '新加坡航空', TR: '酷航', TG: '泰國航空', VZ: '泰國越捷', SL: '泰國獅航', FD: '泰國亞洲航空', AK: '亞洲航空', D7: '全亞洲航空', MH: '馬來西亞航空', VN: '越南航空', VJ: '越捷航空', PR: '菲律賓航空', '5J': '宿霧太平洋', Z2: '菲律賓亞洲航空', GA: '印尼鷹航', EK: '阿聯酋航空', EY: '阿提哈德航空', QR: '卡達航空', TK: '土耳其航空', UA: '聯合航空', DL: '達美航空', AA: '美國航空', AC: '加拿大航空', HA: '夏威夷航空', BA: '英國航空', AF: '法國航空', KL: '荷蘭航空', LH: '漢莎航空', LX: '瑞士航空', OS: '奧地利航空', QF: '澳洲航空', NZ: '紐西蘭航空', CA: '中國國際航空', MU: '中國東方航空', CZ: '中國南方航空', MF: '廈門航空'};

let lib;
export async function readPdf(file) {
  lib ??= (async () => {
    const [pdf, worker] = await Promise.all([import('./vendor/pdf/pdf.min.js'), import('./vendor/pdf/pdf.worker.min.js')]);
    globalThis.pdfjsWorker = worker; return pdf;
  })().catch(e => { lib = null; throw e; });
  const pdf = await (await lib).getDocument({data: await file.arrayBuffer(), isEvalSupported: false, disableFontFace: true}).promise, lines = [];
  for (let n = 1; n <= Math.min(pdf.numPages, 8); n++) {
    const rows = [];
    for (const i of (await (await pdf.getPage(n)).getTextContent()).items) {
      if (!i.str?.trim()) continue;
      const x = i.transform[4], y = i.transform[5], row = rows.find(r => Math.abs(r.y - y) < 3);
      row ? row.list.push([x, i.str]) : rows.push({y, list: [[x, i.str]]});
    }
    rows.sort((a, b) => b.y - a.y).forEach(r => lines.push(r.list.sort((a, b) => a[0] - b[0]).map(p => p[1]).join(' ').normalize('NFKC').replace(/\s+/g, ' ').replace(/([\u3400-\u9fff]) (?=[\u3400-\u9fff])/g, '$1').trim()));
  }
  pdf.destroy();
  return lines;
}

const iso = (y, m, d) => `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const clock = t => `${t.replace(':', '').padStart(4, '0').slice(0, 2)}:${t.replace(':', '').padStart(4, '0').slice(2)}`;
// 只有英文地名時，對照常見機場
const AIRPORTS = {TAOYUAN: '桃園', SONGSHAN: '台北松山', KAOHSIUNG: '高雄', TAICHUNG: '台中', NARITA: '成田', HANEDA: '羽田', KANSAI: '關西', ITAMI: '伊丹', KOBE: '神戶', CHITOSE: '新千歲', CHUBU: '名古屋中部', NAGOYA: '名古屋', FUKUOKA: '福岡', NAHA: '那霸', OKINAWA: '沖繩', SENDAI: '仙台', KUMAMOTO: '熊本', KAGOSHIMA: '鹿兒島', HIROSHIMA: '廣島', OKAYAMA: '岡山', TAKAMATSU: '高松', MATSUYAMA: '松山', KOMATSU: '小松', NIIGATA: '新潟', HAKODATE: '函館', INCHEON: '仁川', GIMPO: '金浦', GIMHAE: '釜山', BUSAN: '釜山', JEJU: '濟州', DAEGU: '大邱', 'HONG KONG': '香港', MACAU: '澳門', CEBU: '宿霧', MANILA: '馬尼拉', CLARK: '克拉克', BORACAY: '長灘島', CATICLAN: '長灘島', SUVARNABHUMI: '曼谷蘇凡納布', 'DON MUEANG': '曼谷廊曼', BANGKOK: '曼谷', 'CHIANG MAI': '清邁', PHUKET: '普吉', CHANGI: '新加坡', SINGAPORE: '新加坡', 'KUALA LUMPUR': '吉隆坡', PENANG: '檳城', 'KOTA KINABALU': '亞庇', DENPASAR: '峇里島', BALI: '峇里島', JAKARTA: '雅加達', 'HO CHI MINH': '胡志明市', HANOI: '河內', 'DA NANG': '峴港', DANANG: '峴港', 'PHU QUOC': '富國島', 'NHA TRANG': '芽莊', 'PHNOM PENH': '金邊', PALAU: '帛琉', GUAM: '關島'};
const place = s => {
  if (/[\u4e00-\u9fff]/.test(s)) return s.replace(/台灣|臺灣|國際機場|機場/g, '').trim() || s;
  const hit = Object.keys(AIRPORTS).find(k => s.toUpperCase().includes(k));
  return hit ? AIRPORTS[hit] : s;
};

// near：旅程出發日。機票上的航班日期沒有年份，優先用開票日推算，沒有開票日才用旅程日期
export function parseTicket(lines, near) {
  const text = lines.join('\n'), issued = text.match(/\bDATE\s*:?\s*(\d{1,2})\s*([A-Z]{3})\s*(\d{4})/i);
  const base = issued && MONTHS.includes(issued[2].toUpperCase()) ? iso(+issued[3], MONTHS.indexOf(issued[2].toUpperCase()), +issued[1]) : '';
  const date = s => {
    const [, d, mon, yy] = s.match(/(\d{1,2})([A-Z]{3})(\d{2,4})?/), m = MONTHS.indexOf(mon); if (m < 0) return '';
    if (yy) return iso(yy.length === 2 ? 2000 + +yy : +yy, m, +d);
    if (base) { const same = iso(+base.slice(0, 4), m, +d); return same >= base ? same : iso(+base.slice(0, 4) + 1, m, +d); }
    const y = +near.slice(0, 4), t = Date.parse(near);
    return [y - 1, y, y + 1].map(v => iso(v, m, +d)).sort((a, b) => Math.abs(Date.parse(a) - t) - Math.abs(Date.parse(b) - t))[0];
  };
  const code = text.match(/(?:BOOKING REF(?:ERENCE)?|訂位代[碼號]|PNR)\s*:?\s*([A-Z0-9]{6})\b/i)?.[1] || '';
  const legs = [];
  let leg = null, last = '';
  for (const line of lines) {
    const go = line.match(/^(.+?)\s+([A-Z][A-Z0-9]|\d[A-Z])\s?(\d{1,4})\s+(\S+)\s+(\d{1,2}[A-Z]{3}(?:\d{2,4})?)\s+(\d{1,2}:?\d{2})\b(.*)$/);
    if (go) {
      const bag = go[7].match(/\b(\d+)\s?(PC|KG?)\b/i);
      leg = {from: go[1], flight: `${go[2]}${+go[3]}`, airline: AIRLINES[go[2]] || go[2], date: date(go[5]), time: clock(go[6]), bag: bag ? `${bag[1]} ${/pc/i.test(bag[2]) ? '件' : '公斤'}` : '', gates: ['', '']}; last = 'from'; continue;
    }
    const gate = line.match(/^(?:TERMINAL|航站|航廈)\s*:?\s*(\w+)/i);
    if (gate && (leg || last === 'to')) { const l = leg || legs[legs.length - 1]; if (l) l.gates[last === 'to' ? 1 : 0] = gate[1]; continue; }
    const to = leg && line.match(/^(.+?)\s+(\d{1,2}[A-Z]{3}(?:\d{2,4})?)\s+(\d{1,2}:?\d{2})$/);
    if (to) { legs.push({...leg, to: to[1], endDate: date(to[2]), endTime: clock(to[3])}); leg = null; last = 'to'; }
  }
  // 同一班可能有英文和中文兩份，留中文地名
  const found = new Map(), chinese = s => /[\u4e00-\u9fff]/.test(s);
  for (const l of legs) { const k = l.flight + l.date, old = found.get(k); if (!old || chinese(l.from) && !chinese(old.from)) found.set(k, l); }
  return [...found.values()].map(l => ({title: l.flight, airline: l.airline, from: place(l.from), to: place(l.to), date: l.date, time: l.time, endDate: l.endDate, endTime: l.endTime, code, bag: l.bag, link: '',
    memo: [l.gates[0] && `出發第 ${l.gates[0]} 航廈`, l.gates[1] && `抵達第 ${l.gates[1]} 航廈`].filter(Boolean).join('，')}));
}
