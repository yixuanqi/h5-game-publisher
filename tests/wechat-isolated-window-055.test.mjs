import test from 'node:test';
import assert from 'node:assert/strict';
import {createIsolatedWindow} from '../platforms/wechat/runtime/isolated-window.mjs';

test('does not leak browser idle callbacks into the WeChat isolated window',()=>{
  const domWindow={document:{},requestIdleCallback(){throw new TypeError('Illegal invocation');},cancelIdleCallback(){throw new TypeError('Illegal invocation');},AudioContext(){},webkitAudioContext(){},OfflineAudioContext(){},webkitOfflineAudioContext(){}};
  const win=createIsolatedWindow(domWindow);
  assert.equal(win.requestIdleCallback,undefined);
  assert.equal(win.cancelIdleCallback,undefined);
  for(const name of ['AudioContext','webkitAudioContext','OfflineAudioContext','webkitOfflineAudioContext'])assert.equal(win[name],undefined,name+' must not leak browser audio APIs into WeChat');
  assert.equal(win.document,domWindow.document);
  assert.equal(win.window,win);
});
