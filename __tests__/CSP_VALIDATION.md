# Verificação de CSP

O renderer desktop e a interface web carregam scripts da mesma origem. O cabeçalho HTTP e as tags `meta` usam `script-src 'self'`. Os estilos das telas principais ainda permitem `unsafe-inline`. No overlay, os ouvintes de clique residem em `overlay.js`, carregado pelo HTML.

1. Abra as telas desktop e web. No painel Network, confira o cabeçalho Content-Security-Policy da resposta HTML e compare com a tag meta.
2. Verifique no Console se houve bloqueio de script e confirme que a navegação entre abas funciona.
3. Abra o QR e confira que a imagem é uma URL `data:image/png`. O endereço do computador é codificado no próprio servidor.
4. Para exercitar os botões de cancelar e fechar sem executar comandos no sistema, use o teste de interface com o executor simulado.
