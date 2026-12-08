# Treinaê — v2 (front-end)

Front-end completo do Treinaê como **PWA** (Progressive Web App), em **React + Vite + Motion**: instala na tela inicial, abre em tela cheia, funciona sem internet e se atualiza sozinho. Liga na API quando `VITE_API_URL` está definido (veja `.env.example`); sem isso, ou em links de revisão `?tela=`/`#tela`, roda em modo demonstração com os dados de `src/data/`.

## Documentos

- [`docs/BACKEND.md`](../docs/BACKEND.md) — especificação do backend tela a tela: dados, endpoints, regras, modelo de dados e ordem de implementação.

## Fotos dos exercícios

Os 54 exercícios curados têm fotos locais em `src/assets/exercicios/` (free-exercise-db, domínio público). O catálogo ampliado (`src/data/catalog-extra.json`, gerado por `scripts/catalog/build_catalog.py`) usa imagens remotas: fotos do free-exercise-db (GitHub) e ilustrações SVG do Workout Guide (jsDelivr, CC BY-SA 4.0, crédito na tela do exercício). O service worker guarda essas imagens depois da primeira visualização. Sem imagem, o `ExArt` mostra a ilustração reserva.

## Rodar

```bash
npm install
npm run dev            # http://localhost:5173 (no desktop aparece numa moldura de iPhone)
npm run build          # dist/ = o PWA pronto (service worker, manifest, ícones)
npm run preview        # testa o build com o service worker em http://localhost:4173
npm run build:single   # dist-single/index.html com tudo embutido (prévia, sem service worker)
```

## Abrir qualquer tela direto

Acrescente `?tela=` (ou `#tela`, ex.: `#exec`) na URL. Extras: `&estado=vazio|offline|erro|carregando`, `&cor=lima|brasa|oceano|menta|orquidea|ametista|sol`, `&modo=light|dark`.

| Área | Telas (`?tela=`) |
| --- | --- |
| Entrada | `splash` · `welcome` · `auth` · `auth-email` · `forgot` · `consent` · `who` · `new-profile` · `anamnese` (`&passo=0..6`) · `install` · `perm-notif` · `generating` · `plan-ready` |
| Abas | `hoje` · `treinos` · `alimentacao` · `progresso` |
| Treino | `workout` · `exec` · `swap` · `rest` · `coach` · `pain` · `finish` · `edit-workout` · `edit-plan` · `library` · `exercise` |
| Alimentação | `meal-add` · `meal-week` |
| Progresso | `history` · `session` · `records` |
| Conta | `perfil` · `family` · `invite` · `edit-profile` · `add-profile` · `appearance` · `notifications` · `units` · `install-app` · `data-export` · `help` · `legal` · `about` · `account` · `delete-account` · `paywall` |
| Estados | `hoje&estado=vazio` · `hoje&estado=carregando` · `hoje&estado=offline` · `generating&estado=erro` · `coach&estado=erro` · `progresso&estado=vazio` · `alimentacao&estado=vazio` |

## Estrutura

```
src/
  main.jsx            entrada + mapeamento de ?tela=
  App.jsx             pilhas por aba, tab bar, mini player, covers e sheets
  store.jsx           estado global (perfis, plano, treino em andamento, refeições, ajustes)
  styles.css          tokens (modo + paleta), material, tipografia e componentes
  lib/
    palettes.js       as 7 paletas e applyTheme()
    physics.js        projeção de momentum, rubber-band, springs da casa
    pwa.js            service worker, instalação, wake lock e notificações
    haptics.js        vibração (Android); no iOS fica silencioso
    storage.js        persistência local (localStorage)
  nav/
    nav.jsx           navegação: push/pop, covers, sheets, confirmação e voltar do Android (via histórico)
    Stack.jsx         pilha com swipe-back pela borda
  ui/                 kit (botões, listas, toggles, anéis…), Sheet/Cover arrastáveis, ícones
  screens/            entrada/, abas/, treino/, conta/ + registry.js
```

## Decisões de design

- **Paleta por perfil.** Cada pessoa da família escolhe uma das 7 paletas na criação do perfil ou em Aparência; ao trocar de perfil o app inteiro troca de cor. A escolha é aplicada ao vivo (prévia real). Cada paleta tem cor de texto própria para o modo claro, para manter contraste.
- **Perfil virou avatar.** A 4ª aba passou a ser Alimentação (uso diário); Perfil abre pelo avatar em uma tela que sobe, com pilha própria.
- **Movimento.** Springs sem overshoot por padrão; bounce só depois de impulso (flick no carrossel de exercícios, sheet solta com velocidade) e na tela de treino concluído. Toda animação parte do valor atual na tela, então dá para agarrar no meio e inverter.
- **Gestos.** Swipe-back pela borda (com rubber-band), sheets com snap points e projeção de momentum, carrossel de exercícios 1:1, mini player que abre puxando para cima, reordenação de exercícios pela alça.
- **Feedback no toque.** Botões reagem no pointer-down e cancelam se o dedo sair.
- **Materiais.** Tab bar, barras e sheets translúcidas com o conteúdo passando por baixo; a barra superior só ganha material quando há conteúdo embaixo.
- **Tipografia.** Archivo (títulos e números, com tracking negativo nos tamanhos grandes) + fonte do sistema no texto corrido. Tamanhos em `rem` para respeitar o tamanho de texto do usuário.
- **Acessibilidade.** `prefers-reduced-motion`, `prefers-reduced-transparency` e `prefers-contrast`, também como opções dentro do app; alvos de toque ≥ 44 px; labels e papéis ARIA.
- **Tab bar some em telas empilhadas**, para a ação principal (ex.: "Começar treino") ter espaço.

## O que o PWA faz

- **Instala na tela inicial** com ícone, nome e tela cheia (manifest + ícones 192/512/maskable/apple-touch). No Android/Chrome o app oferece o botão "Instalar"; no iPhone ensina o caminho Compartilhar › Adicionar à Tela de Início.
- **Funciona offline** depois de aberto uma vez: o service worker guarda todo o app (~700 KB). Treino, timer e registro de séries funcionam sem internet; o personal e a geração de plano avisam quando precisam de conexão.
- **Atualiza sem atrapalhar**: quando há versão nova, aparece "Nova versão disponível · Atualizar" e a pessoa escolhe a hora — nunca recarrega no meio de um treino.
- **Botão/gesto voltar do Android** fecha sheet, volta tela ou minimiza o treino, em vez de sair do app.
- **Tela acesa** durante a execução do treino (Screen Wake Lock).
- **Fim do descanso** vira notificação do sistema se o app estiver em segundo plano e a pessoa tiver permitido.
- **Atalhos** no ícone (Android): Treino de hoje e Registrar refeição.

## Limites da web (por plataforma)

| Recurso | Android (Chrome) | iPhone (Safari) |
| --- | --- | --- |
| Instalar | Botão no app ou menu ⋮ | Compartilhar › Adicionar à Tela de Início |
| Offline | Sim | Sim |
| Notificações | Sim | Só com o app instalado (iOS 16.4+) |
| Vibração (haptics) | Sim | Não |
| Tela acesa no treino | Sim | Sim (iOS 16.4+) |
| Lembrete com o app fechado | Precisa de Web Push no backend | Precisa de Web Push no backend, app instalado |
| Apple Saúde / Health Connect | Não existe para web | Não existe para web |

## Publicar

O PWA precisa de **HTTPS**. Suba a pasta `dist/` em qualquer hospedagem estática:
- **Netlify Drop**: arraste a pasta `dist` em app.netlify.com/drop (sem conta, em segundos);
- **Vercel / Cloudflare Pages / GitHub Pages**: aponte para o repositório com build `npm run build` e saída `dist`.

Depois abra o link no celular e instale. Para conferir, rode o Lighthouse (DevTools › Lighthouse › PWA).

**Lojas, se quiser depois**: a Play Store aceita PWA empacotado como TWA (PWABuilder ou Bubblewrap), sem reescrever nada. A App Store não aceita PWA puro: aí seria preciso um invólucro nativo (ex.: Capacitor) usando este mesmo código.

## Falta fora do front

- Backend, autenticação real (Sign in with Apple JS, Google Identity Services) e a IA do personal (hoje as respostas são simuladas)
- Web Push no backend para lembretes com o app fechado
- Cobrança web da assinatura (ex.: Stripe, Mercado Pago, Pix recorrente)
- Fotos para os ~840 exercícios restantes do catálogo (hoje só os 30 usados no app estão embutidos)
- Textos finais de Termos e Privacidade revisados por advogado
