import test from 'node:test';
import assert from 'node:assert/strict';
import {createIsolatedWindow} from '../platforms/wechat/runtime/isolated-window.mjs';

test('does not leak browser idle callbacks into the WeChat isolated window',()=>{
  const domWindow={document:{},requestIdleCallback(){throw new TypeError('Illegal invocation');},cancelIdleCallback(){throw new TypeError('Illegal invocation');}};
  const win=createIsolatedWindow(domWindow);
  assert.equal(win.requestIdleCallback,undefined);
  assert.equal(win.cancelIdleCallback,undefined);
  assert.equal(win.document,domWindow.document);
  assert.equal(win.window,win);
});
