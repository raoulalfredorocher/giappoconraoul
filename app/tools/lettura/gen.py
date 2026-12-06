# Genera app/data/lettura.json da frasi.txt. Uso: python3 app/tools/lettura/gen.py
import json, os, re, sys
H = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.abspath(os.path.join(H, '../../..'))
def hira(s): return ''.join(chr(ord(c) - 0x60) if 'ァ' <= c <= 'ヶ' else c for c in s)
RO = dict(zip('あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽゔ',
  'a i u e o ka ki ku ke ko sa shi su se so ta chi tsu te to na ni nu ne no ha hi fu he ho ma mi mu me mo ya yu yo ra ri ru re ro wa o n ga gi gu ge go za ji zu ze zo da ji zu de do ba bi bu be bo pa pi pu pe po vu'.split()))
SY = {'ゃ': 'a', 'ゅ': 'u', 'ょ': 'o'}; SV = {'ぁ': 'a', 'ぃ': 'i', 'ぅ': 'u', 'ぇ': 'e', 'ぉ': 'o'}
MAC = {'a': 'ā', 'i': 'ī', 'u': 'ū', 'e': 'ē', 'o': 'ō'}
SPECIAL = {'こんにちは': 'konnichiwa', 'こんばんは': 'konbanwa'}
def romaji(k):
  if k in SPECIAL: return SPECIAL[k]
  a = list(k); out = ''; i = 0
  while i < len(a):
    c = a[i]; n = a[i + 1] if i + 1 < len(a) else ''
    if c == 'ー': out = out[:-1] + MAC.get(out[-1:], out[-1:]); i += 1; continue
    if c == 'っ':
      nx = romaji(''.join(a[i + 1:])) if i + 1 < len(a) else ''
      out += 't' if nx.startswith('ch') else nx[:1]; i += 1; continue
    if n in SY and c in RO:
      b = RO[c]; out += (b[:-1] if b in ('shi', 'chi', 'ji') else b[:-1] + 'y') + SY[n]; i += 2; continue
    if n in SV and c in RO:
      b = RO[c]; st = {'fu': 'f', 'te': 't', 'de': 'd', 'u': 'w', 'vu': 'v', 'shi': 'sh', 'chi': 'ch', 'ji': 'j'}.get(b, b[:-1])
      out += st + SV[n]; i += 2; continue
    if c == 'ん' and n and (RO.get(n, 'x')[0] in 'aiueoy'): out += "n'"; i += 1; continue
    out += RO.get(c, c); i += 1
  out = re.sub('ou|oo', 'ō', out); out = re.sub('uu', 'ū', out)
  return out
PART = {'は': 'wa', 'へ': 'e', 'を': 'o', 'ハ': 'wa', 'ヘ': 'e', 'ヲ': 'o'}
PUNCT = set('。、？！')
out = []; sec = None; cnt = {}; nex = {}; ex = exj = ''
for ln in open(os.path.join(H, 'frasi.txt'), encoding='utf-8'):
  ln = ln.rstrip('\n')
  if not ln or ln.startswith('# '): continue
  if ln.startswith('### '): ex, exj = ln[4:].strip().split('|'); nex[sec] = nex.get(sec, 0) + 1; continue
  if ln.startswith('## '): sec = ln[3:].strip(); continue
  lv, src, it = ln.split('|')
  toks = []; ja = ''; ros = []
  items = []  # (testo token, spazio prima)
  for piece in src.split('/'):
    head, eq, rest = piece.partition('=')
    ws = head.split(' ')
    for j, w in enumerate(ws):
      if not w: continue
      items.append((w + (eq + rest if j == len(ws) - 1 else ''), j > 0))
  wr = ''
  for t, sp in items:
    p = t.split('=')
    surf = p[0]; rd = p[1] if len(p) > 1 else hira(surf); mean = p[2] if len(p) > 2 else None
    tok = [surf, rd] + ([mean] if mean else []); toks.append(tok)
    if sp and sec != 'mix': ja += ' '
    ja += surf
    if surf in PUNCT: wr += {'。': '.', '、': ',', '？': '?', '！': '!'}[surf]
    else:
      r = PART.get(surf) if (surf in PART and len(toks) > 1) else romaji(hira(rd))
      ros.append(wr); wr = r
  ros.append(wr)
  ro = ' '.join(x for x in ros if x).replace(' ,', ',').replace(' .', '.')
  # romaji: ricostruito parola per parola (le punteggiature si attaccano)
  pre = {'hira': 'h', 'kata': 'k', 'mix': 'm'}[sec]; cnt[sec] = cnt.get(sec, 0) + 1
  kana = ''.join(hira(t[1]) for t in toks)
  out.append({'id': f'{pre}{cnt[sec]:03d}', 's': sec, 'lv': int(lv), 'ja': ja, 'kana': kana, 'ro': ro, 'it': it, 'ex': nex.get(sec, 0), 'ext': ex, 'exj': exj, 't': toks})
json.dump(out, open(os.path.join(ROOT, 'app/data/lettura.json'), 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(out), cnt)
