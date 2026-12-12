import {locale} from './domain/i18n.ts';
declare global {interface Window {virgin42NativeVoice?:boolean}}
const native=(v:string)=>{const u=new URL(location.href);u.search='?runVoice='+encodeURIComponent(v);u.hash='';location.assign(u.href)};
export const canSpeak=()=>!!window.virgin42NativeVoice||('speechSynthesis' in window&&typeof SpeechSynthesisUtterance!=='undefined');
export function setSpeaking(value:boolean){if(window.virgin42NativeVoice)native(value?'enable':'stop');else if(!value)window.speechSynthesis?.cancel()}
export function speakRun(text:string){if(!text||document.hidden)return;if(window.virgin42NativeVoice){native('say '+text.slice(0,230));return}if(!canSpeak())return;const u=new SpeechSynthesisUtterance(text);u.lang=locale;u.rate=1;window.speechSynthesis.cancel();window.speechSynthesis.speak(u)}
