import test from 'node:test';
import assert from 'node:assert/strict';
import {coastStep,releaseVelocity} from './wheel-motion.ts';
test('gentle motion stops at the selected row, aligned fast strokes accelerate, slowing or reversing brakes',()=>{
 assert.equal(releaseVelocity(.14,3,8),0);assert.equal(releaseVelocity(1,2,350),0);
 assert.ok(releaseVelocity(1,1,8)>releaseVelocity(1,0,8));assert.equal(releaseVelocity(-1,4,0),-1);assert.equal(releaseVelocity(4,5,0),4.5);
 assert.ok(releaseVelocity(5,0,0,60)*145<=78.001);
 assert.equal(releaseVelocity(.4,4,0,55),0);
 assert.equal(releaseVelocity(4,4,0,6),0);
 const half=coastStep(2,16),next=coastStep(half.velocity,16),full=coastStep(2,32);assert.ok(Math.abs(full.distance-(half.distance+next.distance))<1e-8);assert.ok(half.velocity<2);assert.ok(coastStep(-2,16).distance<0);
});
