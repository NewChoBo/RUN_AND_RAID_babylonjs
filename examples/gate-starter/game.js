import { openEditor } from '@run-and-raid/gate-editor';
import { events } from './rules.js';

const home = document.querySelector('#project');
const edit = document.querySelector('#edit');
const save = document.querySelector('#export');
const status = home.querySelector('output');
const storageKey = 'gate-starter:' + new URL('.', document.baseURI).pathname;
try {
  const response = await fetch('./project.json');
  if (!response.ok) throw new Error('맵 파일을 불러올 수 없습니다.');
  const library = await response.text();
  edit.disabled = save.disabled = false;
  edit.onclick = () => {
    const lifetime = new AbortController();
    function onExit() {
      lifetime.abort();
      home.hidden = false;
      edit.focus();
    }
    openEditor({ library, storageKey, events, onExit }, lifetime.signal);
    home.hidden = true;
  };
  save.onclick = () => {
    const blob = new Blob([localStorage.getItem(storageKey) ?? library], {
      type: 'application/json',
    });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = 'project.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  };
} catch (error) {
  status.textContent = error.message;
}
