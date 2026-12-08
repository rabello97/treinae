#!/usr/bin/env python3
"""Gera o catálogo ampliado de exercícios do Treinaê.

Junta três bases livres, sem duplicar o que já existe no catálogo curado:

  fx  free-exercise-db (yuhonas)      domínio público  · fotos início/fim
  wg  workout-guide (bryllim)         CC BY-SA 4.0     · ilustrações SVG (3 quadros)
  hx  exercises-dataset (hasaneyldrm) dados MIT        · sem imagem (os GIFs são © Gym visual e NÃO são usados)

Os nomes em português vêm de translations.tsv (editável). Saídas:

  api/src/seed/data/catalog-extra.json   usado pelo seed do backend
  web/src/data/catalog-extra.json        usado pelo front (biblioteca, detalhe, ExArt)

Uso (na raiz do repositório):
  python3 scripts/catalog/build_catalog.py

Baixa as bases do GitHub na primeira execução e guarda em scripts/catalog/.cache/.
"""
import json
import os
import re
import sys
import urllib.request

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, '.cache')

FX_JSON = os.path.join(ROOT, 'api/src/seed/data/free-exercise-db.json')
WG_URL = 'https://raw.githubusercontent.com/bryllim/workout-guide/main/packages/workout-guide/manifest.json'
HX_URL = 'https://raw.githubusercontent.com/hasaneyldrm/exercises-dataset/main/data/exercises.json'

FX_MEDIA = 'https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/exercises/'
WG_VERSION = '1.0.0'
WG_MEDIA = f'https://cdn.jsdelivr.net/npm/@bryllim/workout-guide@{WG_VERSION}/'

SOURCES = {
    'fx': {'license': 'Unlicense (domínio público)', 'attribution': 'free-exercise-db (github.com/yuhonas/free-exercise-db)'},
    'wg': {'license': 'CC BY-SA 4.0', 'attribution': 'Workout Guide, Bryl Lim, a partir de Everkinetic (github.com/bryllim/workout-guide)'},
    'hx': {'license': 'MIT (dados)', 'attribution': 'exercises-dataset, Hasan Eyildirim (github.com/hasaneyldrm/exercises-dataset)'},
}

# ---------- músculo ----------
FX_MUSCLE = {
    'chest': 'Peito', 'triceps': 'Tríceps', 'biceps': 'Bíceps', 'shoulders': 'Ombros', 'lats': 'Costas', 'middle back': 'Costas',
    'lower back': 'Lombar', 'traps': 'Costas', 'quadriceps': 'Pernas', 'hamstrings': 'Posterior', 'glutes': 'Glúteos',
    'calves': 'Panturrilha', 'abductors': 'Glúteos', 'adductors': 'Pernas', 'abdominals': 'Core', 'forearms': 'Antebraço', 'neck': 'Pescoço',
}
WG_MUSCLE = {
    'Core': 'Core', 'Glutes': 'Glúteos', 'Quads': 'Pernas', 'Chest': 'Peito', 'Shoulders': 'Ombros', 'Back': 'Costas',
    'Triceps': 'Tríceps', 'Hamstrings': 'Posterior', 'Lats': 'Costas', 'Legs': 'Pernas', 'Biceps': 'Bíceps', 'Upper Back': 'Costas',
    'Calves': 'Panturrilha', 'Forearms': 'Antebraço', 'Rear Delts': 'Ombros', 'Posterior Chain': 'Posterior', 'Mobility': 'Core',
    'Lower Back': 'Lombar', 'Adductors': 'Pernas', 'Hips': 'Glúteos', 'Full Body': 'Corpo todo', 'Cardio': 'Corpo todo',
}
HX_MUSCLE = {
    'abs': 'Core', 'pectorals': 'Peito', 'biceps': 'Bíceps', 'glutes': 'Glúteos', 'delts': 'Ombros', 'triceps': 'Tríceps',
    'upper back': 'Costas', 'lats': 'Costas', 'calves': 'Panturrilha', 'quads': 'Pernas', 'forearms': 'Antebraço',
    'cardiovascular system': 'Corpo todo', 'hamstrings': 'Posterior', 'spine': 'Lombar', 'traps': 'Costas', 'adductors': 'Pernas',
    'serratus anterior': 'Peito', 'abductors': 'Glúteos', 'levator scapulae': 'Pescoço',
}

# ---------- equipamento: (texto exibido, kind, itens de casa, lugar) ----------
EQUIP = {
    'barbell': ('Barra', 'barra', [], 'academia'),
    'olympic barbell': ('Barra olímpica', 'barra', [], 'academia'),
    'e-z curl bar': ('Barra W', 'barra', [], 'academia'),
    'ez barbell': ('Barra W', 'barra', [], 'academia'),
    'trap bar': ('Barra hexagonal', 'barra', [], 'academia'),
    'dumbbell': ('Halteres', 'halter', ['halteres'], 'ambos'),
    'kettlebells': ('Kettlebell', 'kettlebell', ['kettlebell'], 'ambos'),
    'kettlebell': ('Kettlebell', 'kettlebell', ['kettlebell'], 'ambos'),
    'cable': ('Polia', 'polia', [], 'academia'),
    'rope': ('Corda', 'polia', [], 'academia'),
    'machine': ('Máquina', 'maquina', [], 'academia'),
    'leverage machine': ('Máquina', 'maquina', [], 'academia'),
    'sled machine': ('Máquina (leg press/hack)', 'maquina', [], 'academia'),
    'smith machine': ('Smith', 'smith', [], 'academia'),
    'assisted': ('Máquina assistida', 'maquina', [], 'academia'),
    'skierg machine': ('SkiErg', 'maquina', [], 'academia'),
    'stationary bike': ('Bicicleta ergométrica', 'maquina', [], 'academia'),
    'elliptical machine': ('Elíptico', 'maquina', [], 'academia'),
    'stepmill machine': ('Simulador de escada', 'maquina', [], 'academia'),
    'upper body ergometer': ('Ergômetro de braço', 'maquina', [], 'academia'),
    'body only': ('Peso corporal', 'peso_corporal', [], 'ambos'),
    'body weight': ('Peso corporal', 'peso_corporal', [], 'ambos'),
    'bodyweight': ('Peso corporal', 'peso_corporal', [], 'ambos'),
    'wall': ('Parede', 'peso_corporal', [], 'ambos'),
    'towel': ('Toalha', 'peso_corporal', [], 'ambos'),
    'doorway': ('Batente da porta', 'peso_corporal', [], 'ambos'),
    'chair': ('Cadeira', 'peso_corporal', [], 'ambos'),
    'box': ('Caixa ou degrau', 'peso_corporal', ['step', 'banco'], 'ambos'),
    'bench': ('Banco', 'peso_corporal', ['banco'], 'ambos'),
    'bands': ('Elástico', 'elastico', ['elastico'], 'ambos'),
    'band': ('Elástico', 'elastico', ['elastico'], 'ambos'),
    'resistance band': ('Elástico', 'elastico', ['elastico'], 'ambos'),
    'exercise ball': ('Bola suíça', 'peso_corporal', ['bola_suica'], 'ambos'),
    'stability ball': ('Bola suíça', 'peso_corporal', ['bola_suica'], 'ambos'),
    'trx': ('Fita de suspensão (TRX)', 'peso_corporal', ['trx'], 'ambos'),
    'bosu ball': ('Bosu', 'peso_corporal', [], 'academia'),
    'medicine ball': ('Medicine ball', 'peso_corporal', [], 'ambos'),
    'foam roll': ('Rolo de liberação', 'peso_corporal', ['rolo'], 'ambos'),
    'roller': ('Rolo de liberação', 'peso_corporal', ['rolo'], 'ambos'),
    'wheel roller': ('Roda abdominal', 'peso_corporal', [], 'ambos'),
    'pull-up bar': ('Barra fixa', 'peso_corporal', ['barra_fixa'], 'ambos'),
    'plate': ('Anilha', 'maquina', [], 'academia'),
    'weighted': ('Com carga extra', 'maquina', [], 'academia'),
    'cardio': ('Sem equipamento', 'peso_corporal', [], 'ambos'),
    'tire': ('Pneu', 'maquina', [], 'academia'),
    'hammer': ('Marreta', 'maquina', [], 'academia'),
    'other': ('Outro', 'maquina', [], 'academia'),
}

# nomes que já indicam outro equipamento (ex.: "Barbell" dentro de "other")
NAME_EQUIP = [
    (r'\bsmith\b', 'smith machine'), (r'\bkettlebell', 'kettlebell'), (r'\bdumbbell', 'dumbbell'),
    (r'\bcable\b|\bpulley\b', 'cable'), (r'\bband(s|ed)?\b', 'band'), (r'\bbarbell\b', 'barbell'),
]


def equip_for(raw, name_en):
    key = (raw or 'body only').strip().lower()
    if key in ('other', None):
        for pat, k in NAME_EQUIP:
            if re.search(pat, name_en.lower()):
                key = k
                break
    return EQUIP.get(key, EQUIP['other'])


def kind_of_type(src, e, name_en, muscle):
    n = name_en.lower()
    if src == 'fx':
        if '-smr' in n or n.endswith('smr'):
            return 'mobilidade'
        return {'stretching': 'alongamento', 'cardio': 'cardio', 'plyometrics': 'pliometria',
                'olympic weightlifting': 'olimpico', 'strongman': 'strongman'}.get(e['category'], 'forca')
    if src == 'wg':
        if e.get('isStretch'):
            return 'alongamento'
        if e['equipment'] == 'Cardio' or e['exerciseType'] == 'distance_duration':
            return 'cardio'
        if e['primaryMuscle'] == 'Mobility':
            return 'mobilidade'
        return 'forca'
    # hx
    if e.get('category') == 'cardio' or e.get('target') == 'cardiovascular system':
        return 'cardio'
    if re.search(r'stretch|\bpose\b|yoga', n):
        return 'alongamento'
    return 'forca'


# ---------- padrão de movimento e regiões exigidas (heurística pelo nome em PT) ----------
# Usados para achar variações parecidas e para respeitar limitações (ombro, joelho...).
# É uma estimativa: na dúvida a regra marca a região, porque bloquear demais é mais seguro.
PATTERNS = [
    (r'crucifixo invertido|eleva[cç][aã]o posterior|deltoide posterior|face pull|abertura de bra[cç]os|rear drive', 'abducao_horizontal'),
    (r'crucifixo|crossover|voador|peck deck|cruz de ferro', 'aducao_horizontal'),
    (r'remada alta', 'remada_alta'),
    (r'\bpike\b|parada de m[aã]o', 'empurrar_vertical'),
    (r'rota[cç][aã]o (externa|interna)', 'rotacao_ombro'),
    (r'coice (de gl[uú]teo|de burro|com el[aá]stico|na polia|unilateral na polia)|extens[aã]o de quadril|eleva[cç][aã]o de perna para tr[aá]s|hiperextens[aã]o reversa', 'extensao_quadril'),
    (r'flex[aã]o lateral', 'flexao_lateral'),
    (r'suspens[aã]o (passiva|ativa)|subida na corda', 'puxar_vertical'),
    (r'supino (inclinado|.*inclinad)|flex[aã]o declinada|declinado na m[aá]quina inclinad', 'empurrar_inclinado'),
    (r'supino|flex[aã]o(?! (de pernas|n[oó]rdica|lateral|de lombar|de quadril|de tronco|de punho|abdominal))|chest press|board press|floor press|svend|empurr', 'empurrar_horizontal'),
    (r'desenvolvimento|push press|\bjerk\b|thruster|landmine press|parada de m[aã]o|\bpike\b|press acima|bent press|para press', 'empurrar_vertical'),
    (r'eleva[cç][aã]o (lateral|frontal|em y|em t|com halteres|com um halter|alternada|reta|de deltoide|de ombros)|scaption|eleva[cç][aã]o à frente', 'elevacao_lateral'),
    (r'tr[ií]ceps|mergulho|coice de tr|jm press|tate press|extens[aã]o (com pegador|deitado)', 'extensao_cotovelo'),
    (r'rosca de punho|rosca de dedos|punho|pinça|aperto', 'punho'),
    (r'rosca', 'flexao_cotovelo'),
    (r'puxada|barra fixa|barra supinada|pulldown|muscle up|barra gironda|barra com', 'puxar_vertical'),
    (r'remada', 'puxar_horizontal'),
    (r'encolhimento', 'encolhimento'),
    (r'levantamento terra|\bstiff\b|bom dia|hiperextens|extens[aã]o lombar|rack pull|pull through|swing|clean|arranque|snatch', 'dobradica'),
    (r'ponte|eleva[cç][aã]o p[eé]lvica|frog pump|eleva[cç][aã]o de quadril', 'ponte'),
    (r'afundo|b[uú]lgaro|passada|subida no|step-up|descida do degrau|patinador|cossaco', 'afundo'),
    (r'cadeira extensora|extens[aã]o de pernas', 'extensao_joelho'),
    (r'flexora|flex[aã]o de pernas|flex[aã]o n[oó]rdica|glute ham', 'flexao_joelho'),
    (r'agachamento|leg press|\bhack\b|cadeirinha|belt squat|sissy', 'agachar'),
    (r'abdu[cç][aã]o|abdutora|concha|hidrante|caminhada lateral|caminhada monstro|avi[aã]o de quadril', 'abducao_quadril'),
    (r'adu[cç][aã]o|adutora|copenhagen', 'aducao_quadril'),
    (r'panturrilha', 'panturrilha'),
    (r'rota[cç][aã]o russa|lenhador|rota[cç][aã]o de tronco|wood ?chop|moinho|rota[cç][aã]o com anilha', 'rotacao'),
    (r'prancha|hollow|dead bug|perdigueiro|pallof|l-sit|superman|isometria|isom[eé]tric', 'estabilizacao'),
    (r'abdominal|crunch|eleva[cç][aã]o de (pernas|joelhos)|canivete|rollout|recolhimento|v-up|toque n|dragon flag|tesoura', 'flexao_tronco'),
    (r'caminhada do fazendeiro|carregamento|caminhada com', 'carregar'),
]
STRESS_BY_PATTERN = {
    'empurrar_horizontal': ['ombro', 'punho'], 'empurrar_inclinado': ['ombro', 'punho'], 'empurrar_vertical': ['ombro', 'punho'],
    'aducao_horizontal': ['ombro'], 'abducao_horizontal': ['ombro'], 'elevacao_lateral': ['ombro'], 'remada_alta': ['ombro', 'punho'],
    'extensao_cotovelo': ['ombro'], 'flexao_cotovelo': ['punho'], 'punho': ['punho'], 'puxar_vertical': ['ombro'],
    'puxar_horizontal': ['lombar'], 'encolhimento': [], 'dobradica': ['lombar', 'quadril'], 'ponte': ['quadril'],
    'afundo': ['joelho', 'quadril'], 'extensao_joelho': ['joelho'], 'flexao_joelho': ['joelho'], 'agachar': ['joelho', 'quadril'],
    'abducao_quadril': ['quadril'], 'aducao_quadril': ['quadril'], 'panturrilha': [], 'rotacao': ['lombar'],
    'estabilizacao': [], 'flexao_tronco': ['lombar'], 'carregar': ['lombar', 'punho'],
    'rotacao_ombro': ['ombro'], 'extensao_quadril': ['quadril', 'lombar'], 'flexao_lateral': ['lombar'],
}


def movement(name_pt, etype):
    n = name_pt.lower()
    pattern = next((p for rx, p in PATTERNS if re.search(rx, n)), 'outro')
    if etype in ('alongamento', 'mobilidade', 'cardio'):
        return pattern, []
    st = set(STRESS_BY_PATTERN.get(pattern, []))
    if re.search(r'acima da cabe[cç]a|overhead|por tr[aá]s da nuca|arranque|snatch|jerk|parada de m[aã]o|mergulho', n):
        st.add('ombro')
    if re.search(r'flex[aã]o(?! de pernas| n[oó]rdica)|prancha|parada de m[aã]o|mergulho|clean|barra\b', n) and pattern not in ('agachar', 'afundo', 'dobradica'):
        st.add('punho')
    if etype in ('pliometria',) or re.search(r'salto|saltos|pulo|burpee|pistol|sprint|corrida', n):
        st.add('joelho')
    if etype in ('olimpico', 'strongman') or re.search(r'com barra|curvad|cavalinho|pendlay|terra|bom dia|clean|arranque|pneu|tora|pedra', n):
        if pattern not in ('flexao_cotovelo', 'extensao_cotovelo', 'punho', 'empurrar_horizontal', 'empurrar_inclinado'):
            st.add('lombar')
    if re.search(r'pistol|cossaco|sum[oô]|profundo', n):
        st.add('quadril')
    return pattern, sorted(st)


def load_json(url, name):
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, name)
    if not os.path.exists(path):
        print(f'baixando {url}')
        with urllib.request.urlopen(url, timeout=60) as r:
            open(path, 'wb').write(r.read())
    return json.load(open(path, encoding='utf8'))


def curated_names():
    names = set()
    for f in ('exercises.ts', 'calistenia.ts'):
        t = open(os.path.join(ROOT, 'api/src/seed/data', f), encoding='utf8').read()
        names |= {norm(x) for x in re.findall(r"name: '([^']+)'", t)}
    return names


def norm(s):
    import unicodedata
    s = unicodedata.normalize('NFD', s.lower())
    s = ''.join(c for c in s if unicodedata.category(c) != 'Mn')
    return re.sub(r'[^a-z0-9]+', ' ', s).strip()


def main():
    tr = {}
    for line in open(os.path.join(HERE, 'translations.tsv'), encoding='utf8'):
        if line.startswith('#') or not line.strip():
            continue
        key, _en, pt = line.rstrip('\n').split('\t')
        tr[key] = pt.strip()

    fx = {('fx-' + e['id'].lower().replace('_', '-')): e for e in json.load(open(FX_JSON, encoding='utf8'))}
    wg = {('wg-' + e['slug']): e for e in load_json(WG_URL, 'workout-guide.json')}
    hx = {('hx-' + e['id']): e for e in load_json(HX_URL, 'exercises-dataset.json')}

    taken = curated_names()
    out, skipped = [], 0
    for key, pt in tr.items():
        src = key[:2]
        e = {'fx': fx, 'wg': wg, 'hx': hx}[src].get(key)
        if e is None:
            print(f'aviso: {key} não existe mais na base de origem', file=sys.stderr)
            continue
        n = norm(pt)
        if n in taken:  # nome em PT igual a um curado ou a um já incluído (duplicata entre bases)
            skipped += 1
            continue
        taken.add(n)

        if src == 'fx':
            name_en, raw_equip = e['name'], e['equipment']
            muscle = FX_MUSCLE.get((e['primary'] or ['abdominals'])[0], 'Core')
            sec = [FX_MUSCLE[m] for m in e['secondary'] if m in FX_MUSCLE]
            level = {'beginner': 'Iniciante', 'expert': 'Avançado'}.get(e['level'], 'Intermediário')
            frames = [FX_MEDIA + i for i in e['images'][:2]]
            timed = e['category'] in ('stretching', 'cardio')
            source_id = e['id']
        elif src == 'wg':
            name_en, raw_equip = e['name'], e['equipment']
            muscle = WG_MUSCLE.get(e['primaryMuscle'], 'Core')
            sec = [WG_MUSCLE[m] for m in e.get('secondaryMuscles', []) if m in WG_MUSCLE]
            level = 'Iniciante' if raw_equip == 'Bodyweight' else 'Intermediário'
            # o pacote publicado no npm (o que o jsDelivr serve) traz os quadros em PNG, não SVG
            frames = [WG_MEDIA + re.sub(r'\.svg$', '.png', f['path']) for f in sorted(e['frames'], key=lambda f: f['index'])]
            timed = e['exerciseType'] in ('duration', 'distance_duration')
            source_id = e['slug']
        else:
            name_en, raw_equip = e['name'], e['equipment']
            muscle = HX_MUSCLE.get(e.get('target'), 'Core')
            sec = [HX_MUSCLE[m] for m in e.get('secondary_muscles', []) if m in HX_MUSCLE]
            level = 'Iniciante' if raw_equip == 'body weight' else 'Intermediário'
            frames = []
            timed = e.get('category') == 'cardio'
            source_id = e['id']
            name_en = re.sub(r'\s*\((male|female)\)|\s*v\. ?\d+', '', name_en).strip()
            name_en = name_en[:1].upper() + name_en[1:]

        etype = kind_of_type(src, e, name_en, muscle)
        if etype in ('alongamento', 'mobilidade'):
            timed = True
        # isometrias são por tempo, venha de qual base vier
        if re.search(r'prancha|isometria|isom[eé]tric|suspens[aã]o (passiva|ativa)|cadeirinha|hollow body|l-sit|parada de m[aã]o$|caminhada do fazendeiro', pt.lower()):
            timed = True
        if re.search(r'suspend|\btrx\b', name_en.lower()) or 'TRX' in pt:
            raw_equip = 'trx'
        elif re.search(r'(stability|exercise) ball|physioball', name_en.lower()):
            raw_equip = 'exercise ball'
        if etype in ('alongamento', 'mobilidade') and (raw_equip or 'other').lower() in ('other', 'none'):
            raw_equip = 'body only'
        equip, kind, home, place = equip_for(raw_equip, name_en)
        sec = sorted({m for m in sec if m != muscle})
        pattern, stresses = movement(pt, etype)
        out.append({
            'id': key, 'name': pt, 'en': name_en, 'muscle': muscle, 'sec': sec,
            'equip': equip, 'kind': kind, 'home': home, 'place': place, 'level': level,
            'type': etype, 'timed': timed, 'img': frames, 'pattern': pattern, 'stresses': stresses,
            'source': src, 'sourceId': source_id,
        })

    # só entra no app exercício com imagem real (foto ou ilustração); os que só têm dados ficam de fora
    sem_imagem = [x for x in out if not x['img']]
    out = [x for x in out if x['img']]
    print(f'{len(sem_imagem)} exercícios sem imagem descartados')
    out.sort(key=lambda x: (x['muscle'], norm(x['name'])))
    api_path = os.path.join(ROOT, 'api/src/seed/data/catalog-extra.json')
    web_path = os.path.join(ROOT, 'web/src/data/catalog-extra.json')
    meta = {'sources': SOURCES, 'count': len(out)}
    json.dump({**meta, 'exercises': out}, open(api_path, 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
    # front: só o necessário para lista, detalhe e imagem, em chaves curtas.
    # img: fx = caminhos relativos a FX_MEDIA; wg = 1 (quadros 1..3 em assets/<slug>/); hx = ausente
    def web_img(x):
        if not x['img']:
            return None
        if x['source'] == 'fx':
            return [u[len(FX_MEDIA):] for u in x['img']]
        return 1
    web = []
    for x in out:
        w = {'id': x['id'], 'n': x['name'], 'en': x['en'], 'm': x['muscle'], 's': x['sec'], 'eq': x['equip'],
             'k': x['kind'], 'pl': x['place'], 'lv': x['level'], 't': x['type'], 'p': x['pattern']}
        if x['timed']:
            w['tm'] = 1
        if x['home']:
            w['h'] = x['home']
        im = web_img(x)
        if im:
            w['i'] = im
        web.append(w)
    json.dump(web, open(web_path, 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
    # padrões dos curados (o front não tem esse campo nos dados dele) — usados nas variações
    cur = {}
    for f in ('exercises.ts', 'calistenia.ts'):
        for line in open(os.path.join(ROOT, 'api/src/seed/data', f), encoding='utf8'):
            m = re.search(r"\bid: [\"']([^\"']+)[\"'].*?\bpattern: [\"'](\w+)[\"']", line)
            if m:
                cur[m.group(1)] = m.group(2)
    json.dump(cur, open(os.path.join(ROOT, 'web/src/data/curated-patterns.json'), 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))
    with_img = sum(1 for x in out if x['img'])
    from collections import Counter
    print(f'{len(out)} exercícios novos ({with_img} com imagem), {skipped} duplicados descartados')
    print('por base:', dict(Counter(x['source'] for x in out)))
    print('por tipo:', dict(Counter(x['type'] for x in out)))
    print('por músculo:', dict(Counter(x['muscle'] for x in out)))
    forca = [x for x in out if x['type'] not in ('alongamento', 'mobilidade', 'cardio')]
    print('padrão definido em', sum(1 for x in forca if x['pattern'] != 'outro'), 'de', len(forca), 'exercícios de força')


if __name__ == '__main__':
    main()
