"""Build a standalone page with the Python standard library."""
import base64
import hashlib
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SHA1 = '2153ae9a7b1c63e8d4d83a807f1c8c1f482f7293'


def read(name):
    return (ROOT / name).read_text(encoding='utf-8-sig')


def compile_banks(rules, data, language, resources):
    # Templates expand to JS functions at build time. Never dispatch ROM opcodes in the browser.
    lines = []
    for bank, plan in enumerate(rules['paths'][language]):
        lines.append('{const b=routines[%d];' % bank)
        overrides = dict(plan['fix'])
        base = 49152 if bank == 15 else 32768
        for start, limit in plan['runs']:
            i = start
            while i < limit:
                p = 16 + bank * 16384 + i
                op = data[p]
                size = rules['lengths'][op]
                key = overrides.get(i, rules['defaults'][op])
                if not size or key < 0 or i + size > limit:
                    raise ValueError('Unexpected instruction at %x' % p)
                pc = base + i
                end = pc + size
                arg = data[p+1] + (256 * data[p+2] if size == 3 else 0)
                dest = end + ((data[p+1] ^ 128) - 128)
                pair = end + 2 + ((data[p+size+1] ^ 128) - 128)
                lines.append(rules['templates'][key].format(
                    i, end, arg, dest, end-1, end+2, end+3, pair, pc))
                if not language:
                    resources[p:p+size] = bytes(size)
                i += size
        lines.append('}')
    return '\n'.join(lines)


def build(path):
    data = path.read_bytes()
    if hashlib.sha1(data).hexdigest() != SHA1:
        raise ValueError('Wrong Japanese ROM. Expected SHA-1 ' + SHA1)
    rules = json.loads(read('PC/rules.json'))
    bundled = (ROOT / 'zh-CN.json').is_file()
    pack = read('zh-CN.json').strip() if bundled else '{"names":[],"blocks":[]}'
    localized = bytearray(data)
    for offset, block in json.loads(pack)['blocks']:
        patch = base64.b64decode(block)
        localized[offset:offset+len(patch)] = patch
    resources = bytearray(data)
    resources[:16] = bytes(16)
    banks = compile_banks(rules, data, 0, resources)
    layout = compile_banks(rules, localized, 1, resources) if bundled else ''
    encoded = base64.b64encode(resources).decode('ascii')
    parts = [
        'const routines=Array.from({length:16},()=>new Array(16384));', banks,
        'const resources=Uint8Array.from(atob("'+encoded+'"),c=>c.charCodeAt(0));',
        rules['entry'], read('PC/state.js'), rules['state'],
        read('PC/sound.js'), read('PC/display.js'), read('PC/machine.js'),
        'function useChineseLayout(){', layout, '}',
        'const chinesePack='+pack+';', 'const storyData='+rules['story']+';']
    for name in ('localize','menu','tactics','debug-pad','original','controls'):
        parts.append(read('PC/'+name+'.js'))
    parts.append('bootOriginal()')
    page = read('PC/page.html').replace('/*GAME*/', '\n'.join(parts))
    output = ROOT / 'game.html'
    temp = ROOT / 'game.html.tmp'
    temp.write_bytes(page.encode('utf-8'))
    temp.replace(output)
    print('Ready:', output)


if __name__ == '__main__':
    try:
        build(Path(sys.argv[1]) if len(sys.argv)>1 else ROOT/'fe2.nes')
    except (OSError, ValueError, KeyError, IndexError) as error:
        sys.exit(str(error))
