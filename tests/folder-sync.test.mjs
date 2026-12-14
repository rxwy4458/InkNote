import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile,access} from 'node:fs/promises';
import vm from 'node:vm';
const read=file=>readFile(new URL('../'+file,import.meta.url),'utf8');

test('Windows no longer offers or starts the external folder mirror',async()=>{
 await assert.rejects(access(new URL('../desktop/exchange.cjs',import.meta.url)),{code:'ENOENT'});
 for(const file of ['windows/app.mjs','windows/folders.mjs','windows/index.html','windows/shelf.mjs','desktop/main.cjs','desktop/preload.cjs']){
  assert.doesNotMatch(await read(file),/笔记库文件夹|exchangeState|exchange-status|exchange:|exchange\.cjs|startLibrarySync|__inknoteLibrary|syncLibrary|scheduleSync|markExchangeDeleted/,file);
 }
 const files=JSON.parse(await read('package.json')).build.files;
 assert.ok(files.includes('!app/app.mjs'));
 assert.ok(files.includes('!app/index.html'));
});

test('Windows exposes Baidu and explicit saves, without folder IPC',async()=>{
 let api;
 const electron={contextBridge:{exposeInMainWorld:(name,value)=>{if(name==='desktop')api=value;}},ipcRenderer:{}};
 vm.runInNewContext(await read('desktop/preload.cjs'),{require:name=>{assert.equal(name,'electron');return electron;}});
 assert.equal(typeof api.baidu,'function');
 assert.equal(typeof api.saveFile,'function');
 assert.ok(!('exchange' in api));
 assert.ok(!('onExchangeChange' in api));
});
