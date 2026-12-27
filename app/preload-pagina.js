// Roda antes dos scripts da página e só põe o tema por cima. Nada é exposto a
// ela. A origem 'user' vence o CSS da página mesmo quando ele usa !important.
'use strict';
const { ipcRenderer, webFrame } = require('electron');
webFrame.insertCSS(ipcRenderer.sendSync('tema-paineis'), { cssOrigin: 'user' });
