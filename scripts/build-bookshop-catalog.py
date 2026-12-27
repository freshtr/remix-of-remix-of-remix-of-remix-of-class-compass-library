"""Bake immutable owner catalogs: python3 scripts/build-bookshop-catalog.py INPUT_DIRECTORY."""
import collections
import json
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
PAGE_SIZE = 48
SELLERS = {'winners': 'Winners Bookshop', 'cemo': 'Cemo Bookshop', 'ugandabookshop': 'Uganda Bookshop', 'godsmercy': "God’s Mercy Bookshop", 'dantty': 'Dantty Books', 'tubaze': 'Tubaze African Books', 'foldedpages': 'Folded Pages', 'daneen': 'Daneen Bookshop', 'pakwa': 'Pakwa Book Store', 'nicebookcentre': 'Nice Book Centre', 'booksfirst': 'Books First Uganda'}

def write(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')

def safe_url(value):
    return value if isinstance(value, str) and re.match(r'^https?://', value, re.I) else ''

def clean(book):
    result = {k: v for k, v in book.items() if v is not None and v != '' and v != []}
    for key in ('thumbnail', 'sourceUrl'):
        result[key] = safe_url(book.get(key))
    desc = str(book.get('description') or '').strip()
    if re.fullmatch(r'\$[a-z]\d+|undefined|null', desc, re.I): desc = ''
    result['options'] = [{'name': option.get('name', 'Options'), 'terms': option.get('terms') or [str(choice.get('name', choice.get('key', ''))) + (' (out of stock)' if choice.get('inStock') is False else '') for choice in option.get('choicesSettings', {}).get('choices', [])]} for option in book.get('options', [])]
    result['title'] = str(book.get('title') or 'Title not supplied')
    result['description'] = desc
    result['classIds'] = book.get('classIds') or []
    result['categoryId'] = book.get('categoryId') or 'general'
    result['currency'] = book.get('currency') or 'UGX'
    return result

if __name__ == '__main__':
    files = sorted(pathlib.Path(sys.argv[1]).glob('*-catalog.json'))
    if not files: raise SystemExit('No catalogs found')
    books = {}
    for file in files:
        for row in json.loads(file.read_text())['books']:
            item = clean(row)
            if item['id'] in books: raise ValueError('Duplicate listing ID: ' + item['id'])
            books[item['id']] = item
    rows = sorted(books.values(), key=lambda b: (b['title'].casefold(), b['id']))
    output = ROOT / 'public/bookshop/data'
    collections_ = collections.defaultdict(list)
    shards = collections.defaultdict(dict)
    card_shards = collections.defaultdict(dict)
    indexes = collections.defaultdict(list)
    counts = collections.Counter()
    for book in rows:
        card = {k: book[k] for k in ('id', 'title', 'thumbnail', 'price', 'priceMax', 'currency', 'stockStatus', 'seller', 'categoryId', 'classIds', 'author') if k in book}
        collections_['all'].append(card)
        collections_['category/' + book['categoryId']].append(card)
        for level in book['classIds']:
            collections_['class/' + level].append(card)
            collections_['class/' + level + '/' + book['categoryId']].append(card)
        shards[book['id'][:2]][book['id']] = book
        card_shards[book['id'][:2]][book['id']] = card
        indexes[book['seller']].append([book['id'], book['title'], book.get('author', ''), book['classIds'], book['categoryId'], book.get('price'), book.get('currency', 'UGX')])
        counts[book['seller']] += 1
    manifest = {'total': len(rows), 'pageSize': PAGE_SIZE, 'sellers': [{'id': k, 'name': SELLERS.get(k, k), 'count': v} for k, v in sorted(counts.items())], 'collections': {k: len(v) for k, v in sorted(collections_.items())}}
    for collection, cards in collections_.items():
        for start in range(0, len(cards), PAGE_SIZE):
            write(output / 'browse' / collection / f'{start // PAGE_SIZE + 1}.json', {'items': cards[start:start + PAGE_SIZE], 'total': len(cards), 'page': start // PAGE_SIZE + 1, 'totalPages': (len(cards) + PAGE_SIZE - 1) // PAGE_SIZE})
    for key, value in shards.items(): write(output / 'books' / f'{key}.json', value)
    for key, value in card_shards.items(): write(output / 'cards' / f'{key}.json', value)
    for key, value in indexes.items(): write(output / 'search' / f'{key}.json', value)
    write(output / 'manifest.json', manifest)
    write(ROOT / 'src/data/bookshop-manifest.json', manifest)
    print(f'{len(rows):,} listings; {len(shards)} detail shards; {len(collections_)} collections')
    for folder in ('books', 'cards', 'browse', 'search'):
        paths = list((output / folder).rglob('*.json'))
        print(folder, len(paths), 'files;', sum(p.stat().st_size for p in paths), 'bytes; largest', max(p.stat().st_size for p in paths))
