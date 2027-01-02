# v0.3.18 — Rank X

## Escopo e contrato para compêndios

O ator possui `type: "rankx"` e `system` independente dos modelos numéricos existentes.
Os campos são texto simples (sem HTML), com listas separadas para nomes e descrições.
O módulo Secret Wars poderá criar documentos Actor deste tipo em compêndios nativos.
Não foram criados personagens do livro nesta versão.

Exemplo mínimo (dados fictícios para teste, sem material do livro):

```json
{
  "name": "Entidade de teste",
  "type": "rankx",
  "img": "icons/svg/mystery-man.svg",
  "system": {
    "biography": {
      "otherNames": "",
      "identity": "",
      "gender": "",
      "height": "",
      "weight": "",
      "size": "",
      "eyes": "",
      "hair": "",
      "distinguishingFeatures": "",
      "origin": "",
      "occupation": "",
      "teams": "",
      "base": ""
    },
    "traits": [],
    "tags": [],
    "narrativePowers": [{"name": "Exemplo", "description": "Descrição narrativa."}],
    "narrativeLimitations": [],
    "narrativeItems": [],
    "history": "",
    "standardBehavior": ""
  },
  "items": [],
  "effects": [],
  "prototypeToken": {
    "bar1": {"attribute": null},
    "bar2": {"attribute": null},
    "displayBars": 0
  }
}
```

Atores Rank X não possuem Rank numérico, Health, Focus, defenses, Karma,
atributos mecânicos, turnos convencionais ou efeitos automáticos.
Descreva poderes, limitações, itens, traits e tags nas listas narrativas.
A representação usa a identidade visual própria do sistema com tema cósmico.
O modo finito opcional do livro, caso desejado, será uma evolução separada.
Não envolve alterações no Charactermancer ou nos compêndios já instalados.

## Validação automatizada

```sh
node --import ./tests/bootstrap-v234.mjs --test tests/*.test.mjs
```

Base v0.3.17: 2.369 testes aprovados. Versão v0.3.18: 2.380 testes
(11 novos), zero falhas e zero ignorados. As asserções de metadados da
versão foram avançadas, e a enumeração esperada de tipos inclui Rank X.
README preservado byte a byte. Não executado em uma instância real
do Foundry VTT: a validação de interface e multiplayer continua necessária.

## Roteiro de aceite no Foundry v14

1. Instalar em ambiente de teste, reiniciar e abrir uma campanha como Mestre.
2. Atores > Criar Ator > Rank X. Conferir nome, imagem e selo de Rank X.
3. Preencher biografia, adicionar/editar/remover entradas nas cinco listas,
   History e Standard Behavior. Sair de cada campo para salvar; fechar e reabrir.
4. Arrastar para a cena. Verificar movimento pelo Mestre, edição de token e
   ausência de barras de Health/Focus. Conferir que não abre HUD convencional,
   não entra na iniciativa, não recebe dano convencional ou condição automática.
5. Com jogador Observer, abrir a ficha e verificar leitura sem edição; com
   permissão Limited, somente nome/retrato. Como Mestre, avaliar também um token
   desvinculado. Recarregar e verificar persistência.
6. Exportar/importar JSON ou arrastar o ator para um compêndio de teste e
   importá-lo de volta. Campos narrativos devem permanecer.
7. Criar Character/NPC/Vehicle, usar ações e iniciativa, aplicar dano e verificar
   Charactermancer, HUD, tripulação e demais fichas sem alteração de regras.
8. Conferir console do Mestre e jogador. Se necessário, retornar à cópia
   v0.3.17 e ao backup do mundo (atores Rank X exigem v0.3.18 ou posterior).
