import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {siteLinks} from '../dist/site-links.js';
import {ENTRY_PAGES,entryHTML} from '../scripts/deploy-entries.mjs';
import {freshSession,SAVE_KEY} from '../dist/session.js';
import {createAdventure,enterAdventureNode} from './helpers/prepared-adventure.mjs';
import {appHarness} from './helpers/app-harness.mjs';

test('版本变化只改变资源基址，三个页面的公开地址不变',async()=>{
  const root='https://example.test/hengchao-beasts/';
  for(const page of ENTRY_PAGES){
    const source=await readFile(new URL('../dist/'+page,import.meta.url),'utf8');
    for(const version of ['vfirst','vnext']){
      const html=entryHTML(source,version),base=html.match(/<base href="([^"]+)">/)[1],baseURI=new URL(base,root+page).href;
      assert.equal(siteLinks(baseURI).home,root);
      assert.equal(siteLinks(baseURI).adventure,root+'adventure.html');
      assert.equal(siteLinks(baseURI).encounter,root+'adventure-encounter.html');
      assert.equal(new URL('style.css',baseURI).href,root+version+'/style.css');
      const script=html.match(/type="module" src="([^"]+)"/)[1];assert(new URL(script,baseURI).pathname.includes('/'+version+'/'));
    }
  }
});
test('预览、域名根目录和项目子目录均定位正确，不把版本前缀带入分享地址',()=>{
  for(const root of ['http://127.0.0.1:5173/','https://example.test/','https://example.test/games/islands/']){
    assert.deepEqual(siteLinks(root+'adventure.html'),siteLinks(root+'vabc123/'));
    assert.equal(siteLinks(root).supply,root+'#supply');
  }
});
test('固定入口拒绝非法资源版本，避免构建到其他目录',()=>{
  for(const version of ['../','v../../','vbuild/','https://other.test/'])assert.throws(()=>entryHTML('<head>',version),/无效/);
});
function fixture(){const s=freshSession({laboratory:true});s.tutorial={version:1,status:'skipped'};s.autoAdvance=false;s.adventure=enterAdventureNode(createAdventure(s.players[0].cards,s.players[0].cards.slice(0,6).map(c=>c.id),102),'1-0');return s;}
test('节点导航保留大厅与冒险模式，暂停入口和节点规则仍可用',()=>{
  const h=appHarness(fixture(),{adventureScene:true});
  assert.match(h.app.innerHTML,/data-action="adventure-lobby">对局大厅/);
  assert.match(h.app.innerHTML,/data-action="adventure-map" class="active" aria-current="page">冒险模式/);
  assert.match(h.app.innerHTML,/暂停并返回路线/);assert.match(h.app.innerHTML,/冒险节点规则/);
});
test('节点返回大厅前写入进度，保存失败重试保持原目标且不结算或发包',()=>{
  const s=fixture(),h=appHarness(s,{adventureScene:true});h.blockStorage();h.click('adventure-lobby');assert.equal(h.run('window.location.href'),'');
  h.blockStorage(false);h.click('retry-save');assert.equal(h.run('window.location.href'),'./');
  const after=JSON.parse(h.storage.get(SAVE_KEY));assert.deepEqual(after.adventure,s.adventure);assert.deepEqual(after.players,s.players);assert.equal(after.supply.packs,0);
});
