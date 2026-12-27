# Godzilla Sourcebook — v0.2.294

Base: v0.2.293. Fonte para os quatro acréscimos: Godzilla Sourcebook, p.35.

## Validação
- 1.906 testes automatizados aprovados, 0 falhas, incluindo oito novos testes sobre os poderes, elementos, fraqueza e integração.
- Todos os 398 poderes legados e todos os Traits legados preservados logicamente; os logs LevelDB anteriores são prefixos byte a byte dos novos, com novos registros anexados.
- Compêndio de Powers e catálogo: 400 registros. Compêndio de Traits: 76; catálogo auxiliar mantém os registros anteriores mais Weakness: Cadmium.
- Os demais compêndios, README e regras de poderes anteriores não foram alterados; os testes históricos continuam verificando os respectivos snapshots.

## Roteiro de teste no Foundry v14
1. Abrir a criação de personagem: Restoring Factor em Basic, Burrow em Super-Strength (bloqueado no Rank 1, disponível no Rank 2).
2. Arrastar Burrow para a ficha e escolher Escavação no menu de movimentação do token. Comparar velocidade com Corrida, inclusive após Speed Run. Remover o poder e confirmar que não concede deslocamento. O Mestre verifica o material do terreno.
3. Reduzir Focus de um personagem com Restoring Factor, finalizar seu turno e conferir Vigilance recuperada até o máximo. Repetir com avanço/retrocesso do turno. Fora de combate usar o atalho M de recuperação, uma vez por turno narrativo.
4. Escolher Gravity e obter sucesso comum e Fantástico. No segundo, confirmar o ataque e conferir indicação de recuo vertical. O Mestre aplica distância e elevação de acordo com a situação.
5. Escolher Plasma, verificar concessão gratuita de Weakness: Cadmium. Atacar alvos com RD Health 0, 1 e 3; somente o sucesso Fantástico ignora até dois níveis e causa Em Chamas. Bloqueios não concedem o efeito; o cálculo é individual por alvo. Conferir que Focus DR permanece inalterada.
6. Trocar todos os poderes com Plasma para outro elemento: somente a fraqueza concedida pelo sistema deve sair, não a Trait manual. O Mestre adjudica a proteção inerente e a restrição de Healing Factor em ataques com cádmio.
7. Criar um personagem pelo Charactermancer com Elemental Control e Plasma; a Trait gratuita não deve consumir um ponto.

A validação em uma instância real do Foundry fica a cargo do teste de mesa.
