# Multiverse-D616 v0.3.0 — Consolidação e publicação manual

Data: 24/12/2026. Base: pacote v0.2.304 usado nos testes de combate, SHA-256
`3b3f181e528f7dc25ca0e370d79611d2d2e25c4dfbffc0a7e98cecb5f2976cf4`.

## Escopo e segurança da consolidação

- Etapas 1 a 5 de otimização preservadas, conforme relatórios `optimization-stage1.md` a `optimization-stage5.md`.
- Nenhuma mudança no código de execução, regras, automações, fichas, CSS, imagens ou bancos dos compêndios. Apenas versão e URL de download do manifesto, cabeçalho de changelog, expectativas de metadados de versão nos testes e este documento.
- Não alterar os IDs do sistema, itens, compêndios, paths de bancos, flags, configurações ou migrações existentes. Os 21 arquivos LevelDB em `packs/` (inclusive os arquivos .log que fazem parte dos bancos) são necessários.
- Catálogos JSON antigos permanecem congelados apenas em `tests/fixtures/catalog-v302/` para regressões; não devem retornar à pasta de dados do Charactermancer. Arquivos de modelo, históricos, ferramentas e testes são preservados no ZIP completo, inclusive caminhos legados cujo descarte poderia afetar macros ou versões existentes.
- Nenhum log bruto da mesa, segredo ou arquivo temporário é adicionado. README original permanece intacto.

## Validação

- Suíte completa executada em v0.3.0: 2.014 testes aprovados, zero falhas e zero ignorados, com `node --import ./tests/helpers/foundry-hooks.mjs --test tests/*.test.mjs`.

- O mantenedor executou testes reais de combate na v0.2.304 e enviou console completo. A análise registrou 21 notificações de aplicação de dano, 2 mensagens de Reinforcement, 2 avisos de movimento, inicialização de condições e conclusão de recuperação/novo dia.
- Nenhuma exceção não tratada ou erro explícito do D616 no console. 167 ocorrências textuais de aviso WebGL (o mesmo aviso foi reportado no Chromium/Foundry em https://issues.chromium.org/issues/558254911); 12 erros do módulo externo Force Client Settings (https://foundryvtt.com/packages/force-client-settings). Nenhuma alteração gráfica ou de módulos é introduzida nesta versão.
- Testes simulados não substituem a verificação em cada ambiente; o console não prova cada cálculo nem mede FPS. O pacote v0.3.0 não foi instalado em uma instância Foundry neste ambiente. Como seu motor é idêntico ao da versão testada, a consolidação não reabre automações.
- Antes de publicar, é recomendável instalar o ZIP em uma cópia do mundo e verificar que o Foundry mostra 0.3.0; o pacote anterior permanece disponível para retorno com o backup do mundo.

## Publicação manual no GitHub

Repositório confirmado em leitura: https://github.com/rodrigosinistro/multiverse-D616
Branch padrão: main.

- Tag da release: `v0.3.0`
- Título sugerido: `Multiverse-D616 v0.3.0 — Stable & Optimized`
- Asset: `multiverse-d616-v0.3.0.zip` (usar o ZIP fornecido, não o arquivo Source code.zip do GitHub).
- Manifesto público: `https://raw.githubusercontent.com/rodrigosinistro/multiverse-D616/main/system.json`
- URL de download que o manifesto utiliza: `https://github.com/rodrigosinistro/multiverse-D616/releases/download/v0.3.0/multiverse-d616-v0.3.0.zip`

1. Extrair o ZIP. A pasta `multiverse-d616/` contém toda a versão. Atualizar o conteúdo do repositório na sua raiz (o `system.json` deve ficar na raiz, como já está na main), preservando a pasta .git e demais arquivos de gerenciamento do repositório. Não adicionar uma segunda pasta multiverse-d616 dentro da raiz do repositório.
2. Sincronizar o conjunto completo de arquivos do sistema, revisando as remoções. Se estiverem presentes na versão antiga, remover da pasta `apps/charactermancer/data/` os seis catálogos obsoletos: powers.json, traits.json, tags.json, origins.json, occupations.json e items.json. Não remover os arquivos de modelo e outros dados distribuídos, nem os snapshots em tests/fixtures. Fazer um commit local com as mudanças e revisar o diff.
3. Enviar a revisão para main e criar a release com a tag v0.3.0 no commit correspondente. Anexar o ZIP fornecido com o nome exato acima. Usar a seção v0.3.0 de CHANGELOG.md para as notas da release. Planejar a publicação da release e disponibilização do manifesto juntos, de modo que o link de download não fique pendente por muito tempo.
4. Depois de publicar, confirmar que a URL raw do manifesto retorna version 0.3.0 e que a URL de download aponta ao ZIP da release. Instalar/atualizar via manifesto numa instância de teste, com backup, e confirmar carregamento do sistema e dos sete compêndios.

Não houve commit, push, criação de branch, tag ou release no GitHub por parte do assistente.
