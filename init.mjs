import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const rom='日文原版rom/Fire Emblem Gaiden (Japan).nes';
const expected='2153ae9a7b1c63e8d4d83a807f1c8c1f482f7293';
const digest=(file,alg)=>createHash(alg).update(fs.readFileSync(file)).digest('hex');
const input=process.argv[2]|| (fs.existsSync('fe2.nes')?'fe2.nes':rom);
if(!fs.existsSync(input))throw Error('请在项目根目录放置 fe2.nes 或执行 node init.mjs "ROM路径"');
if(digest(input,'sha1')!==expected)throw Error('日版 NES SHA-1 不匹配，应为 '+expected);
console.log('NES SHA-1 OK',expected);
fs.mkdirSync('日文原版rom',{recursive:true});
if(!fs.existsSync(rom))fs.copyFileSync(input,rom);
if(digest(rom,'sha1')!==expected)throw Error('已有的本地 ROM 校验失败，请检查 '+rom);
const run=(cmd,args)=>execFileSync(cmd,args,{stdio:'inherit'});
const upstream='日文原版rom/fe2';
if(!fs.existsSync(upstream))run('git',['clone','--depth','1','https://github.com/minirop/fe2.git',upstream]);
if(!fs.existsSync(upstream+'/src/bank000.asm'))throw Error('请检查 minirop/fe2 目录');
const vendor='PC/vendor',archive=vendor+'/jsnes.tgz';
fs.mkdirSync(vendor,{recursive:true});
if(!fs.existsSync(archive)){
 const response=await fetch('https://registry.npmjs.org/jsnes/-/jsnes-3.1.0.tgz');
 if(!response.ok)throw Error('JSNES download failed: '+response.status);
 const data=Buffer.from(await response.arrayBuffer());
 fs.writeFileSync(archive,data,{flag:'wx'});
}
if(digest(archive,'sha256')!=='5a7a528ae72130e8034699e6972a55754a869fd64a5b0784ffc0eec13513046b')throw Error('JSNES 校验失败，请检查 '+archive);
run('tar',['-xzf',archive,'-C',vendor]);
await import('./PC/tools/build.mjs');
