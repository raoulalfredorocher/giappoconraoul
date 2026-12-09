# Genera app/data/ripasso.json (frasi del Ripasso). Uso: python3 app/tools/ripasso/gen.py
# Righe: italiano | tessere separate da spazio | romaji delle tessere separati da spazio [| ordine alternativo]
import json, os
WA = """
Io sono studente.|わたし は がくせい です|watashi wa gakusei desu
Io sono italiano.|わたし は イタリアじん です|watashi wa itariajin desu
Il signor Tanaka è insegnante.|たなかさん は せんせい です|Tanaka-san wa sensei desu
Questo è un libro.|これ は ほん です|kore wa hon desu
Mario è medico.|マリオさん は いしゃ です|Mario-san wa isha desu
Io sono impiegato.|わたし は かいしゃいん です|watashi wa kaishain desu
Oggi è lunedì.|きょう は げつようび です|kyō wa getsuyōbi desu
Qui è la stazione.|ここ は えき です|koko wa eki desu
Quella è una penna.|それ は ペン です|sore wa pen desu
La signora Yamada è giapponese.|やまださん は にほんじん です|Yamada-san wa nihonjin desu
"""
KA = """
Tu sei studente?|あなた は がくせい です か|anata wa gakusei desu ka
Questo è un libro?|これ は ほん です か|kore wa hon desu ka
Il signor Tanaka è insegnante?|たなかさん は せんせい です か|Tanaka-san wa sensei desu ka
Che cos'è quello?|それ は なん です か|sore wa nan desu ka
Mario è italiano?|マリオさん は イタリアじん です か|Mario-san wa itariajin desu ka
Dov'è il bagno?|トイレ は どこ です か|toire wa doko desu ka
Tu sei giapponese?|あなた は にほんじん です か|anata wa nihonjin desu ka
Oggi è domenica?|きょう は にちようび です か|kyō wa nichiyōbi desu ka
Quanto costa questo?|これ は いくら です か|kore wa ikura desu ka
Dov'è la stazione?|えき は どこ です か|eki wa doko desu ka
"""
NO = """
Questo è il mio libro.|これ は わたし の ほん です|kore wa watashi no hon desu
Quella è la borsa del signor Tanaka.|それ は たなかさん の かばん です|sore wa Tanaka-san no kaban desu
Quella laggiù è l'auto dell'insegnante.|あれ は せんせい の くるま です|are wa sensei no kuruma desu
Questo è un libro di giapponese.|これ は にほんご の ほん です|kore wa nihongo no hon desu
Questo è il gatto del mio amico.|これ は ともだち の ねこ です|kore wa tomodachi no neko desu
Quello è il mio ombrello.|それ は わたし の かさ です|sore wa watashi no kasa desu
Mario è mio amico.|マリオさん は わたし の ともだち です|Mario-san wa watashi no tomodachi desu
Questo è vino italiano.|これ は イタリア の ワイン です|kore wa itaria no wain desu
Il mio nome è Raoul.|わたし の なまえ は ラウル です|watashi no namae wa Rauru desu
Questa è la mia borsa.|これ は わたし の かばん です|kore wa watashi no kaban desu
"""
# pronomi: italiano | frase con ＿ al posto del pronome | romaji | risposta | dove (io = vicino a me, tu = vicino a te, la = lontano)
KO = """
Questo è un libro.|＿ は ほん です|___ wa hon desu|これ|io
Quello è una penna.|＿ は ペン です|___ wa pen desu|それ|tu
Quella laggiù è una montagna.|＿ は やま です|___ wa yama desu|あれ|la
Che cos'è questo?|＿ は なん です か|___ wa nan desu ka|これ|io
Che cos'è quello?|＿ は なん です か|___ wa nan desu ka|それ|tu
Che cos'è quello laggiù?|＿ は なん です か|___ wa nan desu ka|あれ|la
Questa è la mia borsa.|＿ は わたし の かばん です|___ wa watashi no kaban desu|これ|io
Quello è il tuo ombrello?|＿ は あなた の かさ です か|___ wa anata no kasa desu ka|それ|tu
Quella laggiù è la scuola.|＿ は がっこう です|___ wa gakkō desu|あれ|la
Questo è tè giapponese.|＿ は にほん の おちゃ です|___ wa nihon no ocha desu|これ|io
Quella è una mela.|＿ は りんご です|___ wa ringo desu|それ|tu
Quella laggiù è la stazione.|＿ は えき です|___ wa eki desu|あれ|la
"""
def rows(txt, pre):
    out = []
    for i, l in enumerate(x for x in txt.strip().split('\n') if x.strip()):
        p = l.split('|'); w = p[1].split(); r = p[2].split()
        assert len(w) == len(r), l
        d = {'id': f'{pre}{i+1:02d}', 'it': p[0], 'w': w, 'r': r}
        if len(p) > 3: d['alt'] = [a.split() for a in p[3:]]
        out.append(d)
    return out
def ko(txt):
    out = []
    for i, l in enumerate(x for x in txt.strip().split('\n') if x.strip()):
        it, ja, ro, a, wh = l.split('|')
        assert a in ('これ', 'それ', 'あれ') and wh in ('io', 'tu', 'la')
        assert {'これ': 'io', 'それ': 'tu', 'あれ': 'la'}[a] == wh, l
        out.append({'id': f'ko{i+1:02d}', 'it': it, 'w': ja.split(), 'r': ro.split(), 'a': a, 'at': wh})
    return out
D = {'wa': rows(WA, 'wa'), 'ka': rows(KA, 'ka'), 'no': rows(NO, 'no'), 'ko': ko(KO)}
out = os.path.join(os.path.dirname(__file__), '..', '..', 'data', 'ripasso.json')
json.dump(D, open(out, 'w'), ensure_ascii=False, separators=(',', ':'))
print({k: len(v) for k, v in D.items()})
