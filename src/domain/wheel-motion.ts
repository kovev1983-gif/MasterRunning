// Speeds are pixels per millisecond. Direction follows scrollTop.
export const wheelDecayMs=145;
export function releaseVelocity(measured:number,carry:number,pause:number,stroke=160){
 const speed=measured*Math.exp(-Math.max(0,pause-18)/42);
 if(Math.abs(speed)<.48||Math.abs(stroke)<9)return 0;
 // A single short flick carries roughly its own length. Only deliberate repeated flicks build speed.
 const single=Math.min(Math.abs(speed),Math.max(18,Math.abs(stroke)*1.3)/wheelDecayMs,1.9);
 const residual=Math.abs(speed)>=.85&&Math.sign(speed)===Math.sign(carry)?Math.abs(carry)*.88:0;
 return Math.sign(speed)*Math.min(4.5,single+residual);
}
export function coastStep(velocity:number,ms:number){
 const factor=Math.exp(-ms/wheelDecayMs);
 return {distance:velocity*wheelDecayMs*(1-factor),velocity:velocity*factor};
}
