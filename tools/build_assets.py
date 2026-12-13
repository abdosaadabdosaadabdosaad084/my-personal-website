#!/usr/bin/env python3
# Builds the Quran PWA assets inside GitHub Actions:
#   quran-data.json  (Uthmani text + Muyassar tafsir + English + word dictionary)
#   icon-192.png, icon-512.png, icon-maskable-512.png, apple-touch-icon.png  (from icon.png)
#   fonts/*.woff2    (Amiri Quran + Tajawal, arabic subset)
# Run by .github/workflows/build-assets.yml. No secrets needed.
import json, os, re, sys, time, urllib.request
from concurrent.futures import ThreadPoolExecutor

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120 Safari/537.36',
      'Accept': 'application/json'}

NAMES = ["الفاتحة","البقرة","آل عمران","النساء","المائدة","الأنعام","الأعراف","الأنفال","التوبة","يونس","هود","يوسف","الرعد","إبراهيم","الحجر","النحل","الإسراء","الكهف","مريم","طه","الأنبياء","الحج","المؤمنون","النور","الفرقان","الشعراء","النمل","القصص","العنكبوت","الروم","لقمان","السجدة","الأحزاب","سبأ","فاطر","يس","الصافات","ص","الزمر","غافر","فصلت","الشورى","الزخرف","الدخان","الجاثية","الأحقاف","محمد","الفتح","الحجرات","ق","الذاريات","الطور","النجم","القمر","الرحمن","الواقعة","الحديد","المجادلة","الحشر","الممتحنة","الصف","الجمعة","المنافقون","التغابن","الطلاق","التحريم","الملك","القلم","الحاقة","المعارج","نوح","الجن","المزمل","المدثر","القيامة","الإنسان","المرسلات","النبأ","النازعات","عبس","التكوير","الانفطار","المطففين","الانشقاق","البروج","الطارق","الأعلى","الغاشية","الفجر","البلد","الشمس","الليل","الضحى","الشرح","التين","العلق","القدر","البينة","الزلزلة","العاديات","القارعة","التكاثر","العصر","الهمزة","الفيل","قريش","الماعون","الكوثر","الكافرون","النصر","المسد","الإخلاص","الفلق","الناس"]

NOTICE = """Tanzil Quran Text
Copyright (C) 2007-2021 Tanzil Project
License: Creative Commons Attribution 3.0

This copy of the Quran text is carefully produced, highly verified and continuously monitored by a group of specialists in Tanzil Project.

TERMS OF USE:
- Permission is granted to copy and distribute verbatim copies of this text, but CHANGING IT IS NOT ALLOWED.
- This Quran text can be used in any website or application, provided that its source (Tanzil Project) is clearly indicated, and a link is made to tanzil.net to enable users to keep track of changes.
- This copyright notice shall be included in all verbatim copies of the text, and shall be reproduced appropriately in all files derived from or containing substantial portion of this text.

Please check updates at: http://tanzil.net/updates/"""

HARAKAT = re.compile('[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640\uFEFF]')


def norm(s):
    return HARAKAT.sub('', s).replace('\u0671', '\u0627').strip()


def get(url, tries=5):
    last = None
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90) as r:
                return json.loads(r.read().decode('utf-8'))
        except Exception as e:  # noqa
            last = e
            time.sleep(2 * (i + 1))
    raise RuntimeError('GET failed %s: %s' % (url, last))


def build_data():
    q = get('https://api.alquran.cloud/v1/quran/quran-uthmani')['data']['surahs']
    t = get('https://api.alquran.cloud/v1/quran/ar.muyassar')['data']['surahs']
    e = get('https://api.alquran.cloud/v1/quran/en.sahih')['data']['surahs']
    if not (len(q) == len(t) == len(e) == 114):
        raise RuntimeError('unexpected surah count')

    bracket = re.compile(r'^\(([^)]*)\)\s*(.*)$', re.S)
    surahs, tafsir, eng = [], [], []
    for s in q:
        surahs.append([[a['text'].strip(), a['page'], a['juz']] for a in s['ayahs']])
    for s in t:
        row = []
        for a in s['ayahs']:
            txt = a['text'].strip()
            m = bracket.match(txt)
            row.append(m.group(2).strip() if m else txt)
        tafsir.append(row)
    for s in e:
        eng.append([a['text'].strip() for a in s['ayahs']])

    # word-by-word dictionary from quran.com
    def chapter(ch):
        out, page = [], 1
        while True:
            d = get('https://api.quran.com/api/v4/verses/by_chapter/%d?words=true&word_fields=text_uthmani,translation&per_page=50&page=%d' % (ch, page))
            out.extend(d.get('verses', []))
            if page >= (d.get('pagination') or {}).get('total_pages', 1):
                break
            page += 1
        return out

    allwords = {}

    def collect(ch):
        res = {}
        for v in chapter(ch):
            for w in v.get('words', []):
                if w.get('char_type_name') != 'word':
                    continue
                tr = (w.get('translation') or {}).get('text')
                raw = w.get('text_uthmani') or w.get('text') or ''
                k = norm(raw)
                if not tr or not k:
                    continue
                d = res.setdefault(k, {})
                d[tr] = d.get(tr, 0) + 1
        return res

    with ThreadPoolExecutor(max_workers=4) as ex:
        for res in ex.map(collect, range(1, 115)):
            for k, v in res.items():
                d = allwords.setdefault(k, {})
                for tr, c in v.items():
                    d[tr] = d.get(tr, 0) + c
    words = {k: max(v.items(), key=lambda kv: kv[1])[0] for k, v in allwords.items()}

    # hamza-seat aliases so lookups resolve
    for k, v in list(words.items()):
        a = k.replace('\u0621', '').replace('\u0622', '\u0627').replace('\u0623', '\u0627').replace('\u0625', '\u0627')
        if a and a not in words:
            words[a] = v

    data = {'notice': NOTICE, 'names': NAMES, 'surahs': surahs, 'tafsir': tafsir, 'en': eng, 'words': words}
    out = os.path.join(ROOT, 'quran-data.json')
    with open(out, 'w', encoding='utf-8') as f:
        json.dump(data, f, ensure_ascii=False, separators=(',', ':'))
    print('quran-data.json', os.path.getsize(out), 'bytes,', len(words), 'words')


def build_icons():
    from PIL import Image
    src_path = os.path.join(ROOT, 'icon.png')
    if not os.path.exists(src_path):
        print('icon.png missing, skipping icons')
        return
    src = Image.open(src_path).convert('RGB')
    w, h = src.size
    side = min(w, h)
    sq = src.crop(((w - side) // 2, (h - side) // 2, (w - side) // 2 + side, (h - side) // 2 + side))
    sq.resize((512, 512), Image.LANCZOS).save(os.path.join(ROOT, 'icon-512.png'), optimize=True)
    sq.resize((192, 192), Image.LANCZOS).save(os.path.join(ROOT, 'icon-192.png'), optimize=True)
    sq.resize((180, 180), Image.LANCZOS).save(os.path.join(ROOT, 'apple-touch-icon.png'), optimize=True)
    bg = Image.new('RGB', (512, 512), (11, 18, 34))
    bg.paste(sq.resize((400, 400), Image.LANCZOS), (56, 56))
    bg.save(os.path.join(ROOT, 'icon-maskable-512.png'), optimize=True)
    print('icons built from', src.size)


def build_fonts():
    css_url = 'https://fonts.googleapis.com/css2?family=Amiri+Quran&family=Tajawal:wght@400;700&display=swap'
    req = urllib.request.Request(css_url, headers={'User-Agent': UA['User-Agent']})
    with urllib.request.urlopen(req, timeout=60) as r:
        css = r.read().decode('utf-8')
    os.makedirs(os.path.join(ROOT, 'fonts'), exist_ok=True)
    blocks = re.findall(r'/\*\s*([a-z\-]+)\s*\*/\s*@font-face\s*\{(.*?)\}', css, re.S)
    got = []
    for subset, body in blocks:
        if subset != 'arabic':
            continue
        fam = re.search(r"font-family:\s*'([^']+)'", body).group(1)
        wt = re.search(r"font-weight:\s*(\d+)", body).group(1)
        url = re.search(r'url\((https://[^)]+)\)', body).group(1)
        if fam == 'Tajawal' and wt not in ('400', '700'):
            continue
        name = '%s-%s-arabic.woff2' % (fam.replace(' ', ''), wt)
        path = os.path.join(ROOT, 'fonts', name)
        with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': UA['User-Agent']}), timeout=60) as r:
            open(path, 'wb').write(r.read())
        got.append((name, os.path.getsize(path)))
    print('fonts', got)


if __name__ == '__main__':
    build_data()
    build_icons()
    build_fonts()
    print('done')
