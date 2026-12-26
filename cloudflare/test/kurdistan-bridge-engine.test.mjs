import test from 'node:test';
import assert from 'node:assert/strict';
import {GDTrack,GDCourse,GDEngine} from '../src/kurdistan-bridge-engine.mjs';

function run(seed,frames){
 const course=GDCourse.create(seed);
 const game=GDEngine.create(course);
 const trace=[];
 for(let i=0;i<frames&&!game.done;i++){
  const input={u:Math.sin(i/43)*.55,jump:i%97===0};
  game.update(1/60,input);
  if(i%30===0)trace.push([game.dist(),game.gems,game.score(),game.state]);
 }
 return {course,game,trace};
}

test('Kurdistan Bridge recovered track/course/engine exports the original game primitives',()=>{
 assert.equal(typeof GDTrack.build,'function');
 assert.equal(typeof GDCourse.create,'function');
 assert.equal(typeof GDEngine.create,'function');
 assert.equal(GDCourse.HALF,3.5);
 assert.deepEqual(GDCourse.LANES,[-2.1,0,2.1]);
 assert.equal(GDEngine.STEP,1/120);
});

test('Kurdistan Bridge course and simulation are deterministic for the same server seed and inputs',()=>{
 const a=run(123456,900),b=run(123456,900);
 assert.deepEqual(a.trace,b.trace);
 assert.equal(a.game.dist(),b.game.dist());
 assert.equal(a.game.gems,b.game.gems);
 assert.equal(a.game.score(),b.game.score());
 assert.ok(a.course.end>0);
});

test('Kurdistan Bridge server simulation bounds client input and advances fixed-step physics',()=>{
 const course=GDCourse.create(777),game=GDEngine.create(course);
 game.update(.05,{u:999,u2:999,jump:true});
 assert.ok(game.u<=GDEngine.HALF+.001);
 assert.ok(game.u>=-GDEngine.HALF-.001);
 assert.ok(game.dist()>=0);
 assert.ok(game.time>0);
});
