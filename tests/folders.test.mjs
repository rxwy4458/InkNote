import test from 'node:test';
import assert from 'node:assert/strict';
import {expanded,destination,relocate} from '../windows/folders.mjs';
test('recover missing parents and move a whole branch',()=>{
 const dirs=expanded(['A','A/B'],[{folder:'A/B/C/D'},{folder:'Z'}]);
 assert.deepEqual(dirs,['A','A/B','A/B/C','A/B/C/D','Z']);
 const plan=relocate(dirs,'A/B',destination(dirs,'Z','E','A/B'));
 assert.equal(plan.map('A/B/C/D'),'Z/E/C/D');assert.equal(plan.map('A/B2'),'A/B2');
 assert.throws(()=>destination(dirs,'A/B/C','B','A/B'));
 for(const name of ['..','X/Y','b','NUL','b.'])assert.throws(()=>destination(dirs,'A',name));
});
test('promote descendants without overwriting another folder',()=>{
 const dirs=['A','A/B','A/B/C','A/B/C/D','A/C'];
 const plan=relocate(dirs,'A/B',null);
 assert.equal(plan.map('A/B'),'A');assert.equal(plan.map('A/B/C/D'),'A/C (2)/D');
 assert.equal(plan.map('A/C'),'A/C');assert.deepEqual(relocate(['A'],'A',null).folders,[]);
});
