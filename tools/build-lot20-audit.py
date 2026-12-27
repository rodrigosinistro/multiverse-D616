"""Read-only audit of the shipped catalog, LevelDB, registry and runtime maps.
Classification is a conservative static review, not a multiplayer acceptance test.
Run: python3 tools/build-lot20-audit.py (Node required).
"""
import csv, json, re, html, subprocess, importlib.util
from pathlib import Path
from collections import Counter, defaultdict
ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'audit'
items=json.loads((ROOT/'tests/fixtures/catalog-v302/powers.json').read_text())['items']
runtime=json.loads(subprocess.check_output(['node','--import','./tests/bootstrap-v234.mjs','tools/audit-lot20-runtime.mjs'],cwd=ROOT))
rolls={r['id']:r for r in runtime['rows']}; regs={r['powerId']:r for r in runtime['registry']}
spec=importlib.util.spec_from_file_location('ldb',ROOT/'tools/d616-leveldb.py'); ldb=importlib.util.module_from_spec(spec);spec.loader.exec_module(ldb)
entries=ldb.read_entries(ROOT/'packs/mmc-powers-v0186/000002.log')
pack={v['_id']:v for k,v in entries.items() if k.startswith('!items!')}
assert len(items)==len(pack)==len(rolls)==398 and {i['_id'] for i in items}==set(pack)==set(rolls)
assert set(regs)<=set(pack)
# Scoped overrides. Each status describes the observed implementation, not a guarantee of all rules.
C='Completa'; A='Assistida'; P='Parcial'; N='Narrativa'
manual={}
def mark(s,names,status,source,note):
 for n in names.split('|'):
  key=(s,n);assert key not in manual,key;manual[key]=(status,source,note)
def family(s,prefix,levels,status,source,note):mark(s,'|'.join(f'{prefix} {x}' for x in levels),status,source,note)
for pref in ['Accuracy','Brilliance','Discipline','Sturdy','Uncanny']:
 family('Basic',pref,range(1,5),C,'ActiveEffects do catálogo; native-power-registry-data.mjs','Bônus/RD transferido; validar interação com equipamento e poderes de nível superior.')
family('Basic','Mighty',range(1,5),A,'ActiveEffects do catálogo; native-power-registry-data.mjs','DM e testes não-combate; tamanho efetivo para carga/arremesso depende do Mestre.')
mark('Basic','Reinforced Skeleton',C,'ActiveEffects do catálogo','RD Health transferida.')
mark('Basic','Brawling|Evasion|Integrity|Wisdom',C,'native-power-legacy-bridge.mjs; power-conditions.mjs','Defesa alternativa pelo resolvedor.')
mark('Basic','Flight 1|Flight 2',C,'movement-calculator.mjs; combat/turn-tracker-core.mjs','Modo, velocidade e reserva de movimento; destino e obstáculos sob regras gerais.')
mark('Basic','Group Flight',A,'native-priority-lot7.mjs','Escolha de aliados, velocidade, alcance e concentração; Mestre confirma elegibilidade.')
mark('Basic','Power Cosmic',A,'native-priority-lot17.mjs; power-control-rules.mjs','Todos os poderes elegíveis por Rank; proposta/aprovação e cópia temporária. Custo ativo na utilização; efeitos não integrados seguem manuais.')
mark('Basic','Iconic Item|Iconic Weapon',P,'equipment-permanent-effects.mjs; item-attached-powers.mjs','Equipagem/efeitos existem; Iconic Item Mancer é externo a este ZIP e não foi auditado. Mestre aprova propriedades.')
mark('Basic','Healing Factor',A,'ongoing-power-effects.mjs; native-power-legacy-bridge.mjs','Cura recorrente; depende de configuração da Central.')
mark('Basic','Disguise|Environmental Protection',N,'Catálogo','Identidade, ambiente e circunstâncias resolvidos pelo Mestre; sem simulador de ambiente/disfarce identificado.')
mark('Basic','Shape-Shift',P,'Catálogo; token-size.mjs (mecanismo potencial)','Falta identificar transformação específica, mudança de forma e habilidades naturais temporárias.')
mark('Elemental Control','Elemental Barrier|Elemental Sphere|Elemental Prison|Elemental Push|Elemental Grab|Elemental Suffocation',A,'elemental-advanced.mjs; elemental-area-geometry.mjs; power-conditions.mjs; power-escapes.mjs','Geometria, resolução, efeitos e concentração; seleção, colocação/expulsão e contexto pelo Mestre.')
mark('Elemental Control','Elemental Infusion|Elemental Reinforcement',A,'native-priority-lot5.mjs; reinforcement-after-damage.mjs','Infusão e proteção pós-dano; escolha de arma/recibo e confirmação do Mestre.')
family('Elemental Control','Elemental Protection',range(1,5),A,'elemental-shields.mjs; damage-reduction-helper.js','Proteção e absorção integradas; regra antiga adotada pela mesa, não reavaliada contra errata.')
mark('Elemental Control','Elemental Blast|Elemental Burst|Elemental Barrage|Elemental Ricochet|Supernova',A,'elemental-fantastic.mjs; power-fantastic-damage.mjs; power-rolls.mjs; multiverse-d616.mjs','Ataque, dano e efeitos elementais; conferir seleção/área e custos variáveis por alvo.')
mark('Elemental Control','Elemental Form',P,'Catálogo','Não confirmado controlador de coesão/desagregação e retorno após recuperação de Health.')
mark('Healing',"Let's Go|Never Surrender",A,'native-priority-lot11.mjs; conditions-hud.js','Suporte nos limiares Health/Focus zero; Mestre decide morte/estado definitivo.')
mark('Healing','Cure-All|Restore|Resurrect',P,'power-rolls.mjs','Teste disponível; revisar efeitos de recuperação específicos, TN variável, remoção de condições e custos conforme resultado.')
mark('Illusion','Darkness|Silence Area|Illumination',A,'native-priority-lot6.mjs','Área/luz, duração e concentração; Mestre escolhe posição e contexto.')
mark('Illusion','Group Invisibility|Extend Invisibility',A,'native-priority-lot7.mjs','Invisibilidade e concentração por alvo; objetos e elegibilidade sob arbitragem.')
mark('Illusion','Invisibility|Silence Self',A,'native-power-senses.mjs','Estado e integração sensorial; Mestre arbitra sentidos especiais e detecção.')
mark('Illusion','Static Illusion|Animated Illusion|Grand Illusion',N,'Catálogo','Conteúdo, credibilidade e percepção da ilusão são narrativos; token/Tile opcional poderia auxiliar.')
mark('Illusion','Mirror Images',P,'Catálogo','Falta identificar criação/gestão de duplicatas, segredo de identidade, ataques e troca de posição.')
for s in ['Magic','Telepathy']:
 mark(s,'Astral Form',A,'native-priority-lot19.mjs; movement-calculator.mjs; combat/turn-tracker.mjs','v251: avatar invisível, voo, corpo inconsciente e limpeza vinculada; interações astrais sob Mestre.')
mark('Magic','Possession',A,'native-priority-lot19.mjs','Teste, custo, alvo sem Focus, concentração e TN de saída; transferência de controle e libertação assistidas.')
mark('Telepathy','Telepathic Possession',A,'native-priority-lot19.mjs','Teste Logic com Trouble, alvo sem Focus e TN de saída; elo, controle e libertação pelo Mestre.')
mark('Magic','Brain Drain',A,'native-priority-lot1.mjs; power-rolls.mjs','Dano Focus e recuperação pelo recibo confirmado; revisar dano efetivo/limite máximo.')
mark('Magic','Leech Life|Dispel Spell',A,'native-priority-lot4.mjs','Recuperação por dano confirmado / interrupção de concentração mágica; aprovação do Mestre.')
mark('Magic','Mists of Munnopor|Vapors of Valtorr',A,'native-priority-lot6.mjs; native-priority-lot10.mjs','Área, duração, visibilidade/movimento e ataques posteriores; Mestre posiciona área.')
mark('Magic','Powerful Hex',A,'native-priority-lot17.mjs; power-control-rules.mjs','Cópia temporária de qualquer poder elegível, aprovação e custo; efeitos do simulado conforme cobertura própria.')
mark('Magic','Protection Hex',A,'native-priority-lot2.mjs','Defesa derivada do resultado; aprovação e escopo do efeito.')
mark('Magic','Probability Manipulation Hex',A,'native-priority-lot12.mjs; condition-edge.mjs','Troca Trouble por Edge na rolagem elegível; aliado e gatilho confirmados.')
mark('Magic','Flames of the Faltine|Hellfire Chains|Crimson Bands of Cyttorak',A,'ongoing-power-effects.mjs; repeat-power-attacks.mjs; power-conditions.mjs; power-escapes.mjs','Dano recorrente ou efeitos de contenção, concentração e fuga; Mestre confirma o dano/uso.')
mark('Magic','Penance Stare',A,'power-fantastic-damage.mjs; power-conditions.mjs','Dano de Focus, fator Heroic e paralisia; consequências narrativas manuais.')
mark('Magic','Hex Bolt',A,'power-conditions.mjs; condition-edge.mjs','Dano e Trouble no Fantástico confirmado.')
mark('Magic','Sense Sins|Sense Supernatural|Summon Portal',N,'Catálogo; power-rolls.mjs quando aplicável','Informação/viagem depende do Mestre; não simular informação oculta ou destino automaticamente.')
mark('Magic','Exorcism',P,'power-rolls.mjs (motor geral); native-priority-lot19.mjs (possessão existente)','Não identificado vínculo de exorcismo com possuidor e cancelamento de concentrações; implementar sobre vínculo real.')
mark('Magic','Possess Vehicle',P,'scripts/vehicles/; Catálogo','Não identificado controlador de possessão veicular: controle, velocidade, dano por contato e limpeza.')
mark('Magic','Images of Ikonn',P,'power-rolls.mjs','Teste situacional; verificar duplicatas/efeito visual e resolução própria.')
mark('Martial Arts','Reverse-Momentum Throw',A,'native-priority-lot13.mjs','Reação após erro, postura, dano hipotético e Caído; confirmação do Mestre.')
mark('Martial Arts','Spin & Throw',P,'power-conditions.mjs','Condições mapeadas; arremesso e posição final dependem de arbitragem sem integração específica comprovada.')
for s in ['Martial Arts','Shield Bearer']:mark(s,'Brace for Impact',A,'native-priority-lot14.mjs','Reação com abatimento de dano e vínculo ao recibo; Mestre confirma natureza física.')
mark('Melee Weapons','Riposte',A,'native-priority-lot14.mjs','Contra-ataque ligado a erro anterior; alcance e efeitos de arma sob confirmação.')
mark('Melee Weapons','Exploit',A,'native-priority-lot2.mjs','Gatilho e recibo de dano, redução aplicável; Mestre confirma elegibilidade.')
mark('Ranged Weapons','Point-Blank Parry|Snap Shooting',A,'native-priority-lot14.mjs; power-target-rules.mjs; power-fantastic-damage.mjs','Contra-ataque / seleção de um ou dois alvos e fatores de dano; Mestre confirma cenário.')
mark('Ranged Weapons','Kill Zone',A,'native-priority-lot1.mjs','Integração de gatilho/área; confirmar disparo e alvo no combate.')
mark('Narrative','DNA Manipulation|Magic Masks',N,'Catálogo (Power Set Narrative)','Transformações e concessões narrativas sob autorização do Mestre.')
mark('Narrative','Corrupting Touch',P,'power-rolls.mjs','Ataque de Melee; alteração Heroic/Villainous, Karma e dominação ainda não comprovadas.')
mark('Omniversal Travel','Time-Out',A,'native-priority-lot19.mjs; combat/turn-tracker.mjs','Rodadas exclusivas, recursos renovados e retorno à iniciativa; módulos externos sob arbitragem.')
mark('Omniversal Travel','Instant Replay',A,'native-priority-lot2.mjs','Repetição delimitada de rolagem/recibo; não desfaz o mundo inteiro.')
mark('Omniversal Travel','Time-Out Bubble|Time-Out Tag',P,'native-priority-lot19.mjs (Time-Out individual)','Não comprovada fase exclusiva para grupo ou congelamento de alvo; reutilizar arquitetura sem confundir regras.')
mark('Omniversal Travel','Dimensional Portal|Dimensional Travel|Dimensional Travel Other|Dimensional Travel Together|Enter Dreams|Enter Dreams Together|Enter Dreamtime|Enter Dreamtime Together|Multiversal Portal|Multiversal Travel|Multiversal Travel Other|Multiversal Travel Together|Time Portal|Time Travel|Time Travel Other|Time Travel Together',N,'Catálogo; power-rolls.mjs nos testes resistidos','Destino/linha temporal/universo/sonhos dependem do Mestre; rolagem e custo genéricos quando existentes.')
mark('Phasing','Phase Self|Quick Phase',A,'native-priority-lot3.mjs; native-priority-lot4.mjs','Movimento e interação física/reação; Mestre arbitra efeitos e passagem especiais.')
mark('Phasing','Disrupt Electronics',A,'native-priority-lot17.mjs; power-control-rules.mjs','Mestre identifica tecnologia; bloqueio de itens/efeitos integrados e expiração; controladores externos não abrangidos.')
mark('Plasticity','Body Sheet',A,'concentration.js; activated-movement-powers.mjs','RD, planagem e bloqueio de ataques; conferir interações de movimento.')
mark('Plasticity','Body Sphere',A,'native-priority-lot12.mjs','RD de aliados, co-localização e modo de agarrar; Mestre confirma.')
mark('Plasticity','Bounce Back',P,'native-priority-lot12.mjs','Remove Caído; recibo de queda e salto opcional seguem manuais.')
mark('Plasticity','Flexible Bones 1|Flexible Bones 2',P,'native-power-registry-data.mjs; equipment-permanent-effects.mjs','RD existente; Edge situacional/contorcionismo e fuga requerem confirmação específica.')
mark('Plasticity','Coiling Crush',A,'repeat-power-attacks.mjs; power-conditions.mjs; power-escapes.mjs','Contenção, dano posterior, concentração e fuga.')
mark('Plasticity','Flexible Fingers',N,'Catálogo','Alcance/destreza em interação com objetos depende do Mestre.')
mark('Power Control','Copy Power|Dampen Power|Bump Power|Boost Powers|Power Slider',A,'native-power-control.mjs; power-control-rules.mjs; native-priority-lot17.mjs','Concessão/alterações temporárias nos mecanismos integrados; efeitos externos e critérios narrativos sob Mestre.')
mark('Power Control','Copy Ability|Copy Trait|Clone Moves|Clone Powers|Swap Powers|Shut Down Powers|Steal Power|Steal Powers',P,'Catálogo; power-rolls.mjs quando aplicável','Transferência/bloqueio temporário, restauração e permissões não comprovados para este poder; não confundir com Copy Power.')
for pref in ['Grow','Shrink']:family('Resize',pref,range(1,5),A,'grow-size.mjs; shrink-size.mjs; token-size.mjs','Seleção de tamanho e sincronização de token; espaço disponível/efeitos situacionais com Mestre.')
mark('Resize','Resize Other',A,'resize-other.mjs; token-size.mjs','Toque, alvo e tamanho autorizados; limpeza vinculada.')
mark('Resize','Resize Object',A,'native-priority-lot17.mjs','Tile, centro, tamanho e escala; cenário integrado ao fundo permanece manual.')
mark('Resize','Microdimensional Travel|Macrodimensional Travel',N,'Catálogo','Viagem e destino narrativos.')
mark('Shield Bearer','Rico-Shield|Hurled Shield Bash',A,'rico-shield-chain.mjs; secret-wars-rules.mjs; power-conditions.mjs','Ataques/retorno de escudo, condições e alvos; Mestre confirma trajetória.')
mark('Shield Bearer','Hurled Shield Block',A,'native-power-hurled-shield.mjs; damage-reduction-helper.js','Proteção temporária por ataque; retorno do escudo.')
mark('Sixth Sense','Cosmic Awareness|Detect Supers|Intuition|Microscopic Awareness|Precognition 1|Precognition 2|Precognition 3|Precognition 4|Postcognition 1|Postcognition 2|Postcognition 3|Postcognition 4',N,'Catálogo','Informação oculta, passado, futuro ou percepção especial decididos pelo Mestre; não gerar revelações automaticamente.')
mark('Spider-Powers','Stick Around|Repulse',A,'native-priority-lot18.mjs','Ligação, resistência e movimento assistidos; objetos, colisões e arremesso sob Mestre.')
mark('Spider-Powers','Webtrapping',A,'native-priority-lot3.mjs; power-escapes.mjs','Região desenhada, condição e fuga; Mestre escolhe área.')
mark('Spider-Powers','Venom Sword',A,'native-priority-lot1.mjs; power-conditions.mjs','Arma temporária, DM, Atordoado e limpeza por concentração.')
mark('Super-Speed','Catch Bullets',A,'native-priority-lot2.mjs; damage-reduction-helper.js','Reação vinculada a projétil físico, cancelamento após confirmação.')
mark('Super-Speed','Molecular Destabilization',A,'native-priority-lot13.mjs','Centro de explosão, prévia de alvos, dano e Fantástico; objeto confirmado pelo Mestre.')
mark('Super-Speed','Lightning Actions',A,'native-power-legacy-bridge.mjs; combat/turn-tracker.mjs; custom-automations.mjs','Configurável pela Central: ação e reação extras e Marvel na iniciativa; manter regra original da mesa.')
mark('Super-Strength','Quick Toss',A,'native-priority-lot2.mjs; power-rolls.mjs','Papéis de alvo arremessado/atingido e dano; Mestre decide arremesso e posição.')
mark('Super-Strength','Unrelenting Smash',A,'repeat-power-attacks.mjs; multiverse-d616.mjs','Encadeamento de ataques; confirmação normal por alvo.')
mark('Tactics','Advance',A,'native-priority-lot3.mjs','Movimento extra delimitado e validação de aproximação.')
mark('Telekinesis','Group Levitation',A,'native-priority-lot7.mjs','Grupo, alcance, velocidade, concentração; seleção confirmada.')
mark('Telekinesis','Telekinetic Manipulation',A,'native-priority-lot18.mjs','Mestre decide oposição sem Tile obrigatório; Logic vs Agility, movimento opcional e concentração.')
mark('Telekinesis','Telekinetic Reinforcement',A,'native-priority-lot5.mjs; reinforcement-after-damage.mjs','Conversão de dano excedente vinculada à proteção; confirmação de dano.')
mark('Telekinesis','Telekinetic Barrier|Telekinetic Sphere|Telekinetic Grab',A,'elemental-area-geometry.mjs; power-conditions.mjs; power-escapes.mjs; multiverse-d616.mjs','Proteção/área, contenção e fuga; Mestre escolhe espaço e alvos.')
family('Telekinesis','Telekinetic Protection',range(1,5),A,'elemental-shields.mjs; damage-reduction-helper.js','Controlador compartilhado de proteção; regra de mesa mantida.')
mark('Telepathy','Mental Shelter',A,'native-priority-lot11.mjs','RD Focus temporária para selecionados; concentração e alcance.')
mark('Telepathy','Animal Communication|Animal Bond|Borrow Senses|ESP|Mind Reading|Mind Interrogation|Information Upload|Machine Telepathy|Telepathic Link|Telepathic Network|Sense Emotion',N,'Catálogo; power-rolls.mjs quando aplicável','Informações, comunicação ou percepção do Mestre; testes genéricos não equivalem à revelação do conteúdo.')
mark('Teleportation','Teleport 1|Teleport 2',A,'combat/turn-tracker-core.mjs; combat/turn-tracker.mjs','Reserva, fracionamento e custo; local conhecido/linha de visão dependem do Mestre.')
mark('Teleportation','Blink|Blink Barrage',A,'native-power-blur.mjs; combat/turn-tracker-core.mjs','Reserva por Rank e defesa de Blink Barrage; validar gatilho e posição.')
mark('Teleportation','Blink Defense|Telespot',A,'native-priority-lot13.mjs','Desvio/redirecionamento ligado ao ataque; Telespot Standard e casos sem recibo continuam manuais.')
mark('Translation','Detect Lie|Understand Body Language|Understand Code|Understand Sign Language|Understand Spoken Language|Understand Unusual Communication|Understand Written Language',N,'power-rolls.mjs; Catálogo','Resultado informativo pelo Mestre; testes objetivos quando mapeados (TN ausente em Sign Language no catálogo).')
mark('Translation','Indecipherable',P,'Catálogo','Imunidade a leitura/interrogatório mental não confirmada no resolvedor de telepatia.')
mark('Weather Control','Control Fog',A,'native-priority-lot6.mjs','Área e bloqueio visual; Mestre posiciona/dissipa.')
mark('Weather Control','Weather Chill|Weather Warm',N,'Catálogo','Temperatura e consequências ambientais pelo Mestre.')
mark('Weather Control','Control Weather 1|Control Weather 2|Control Weather 3|Control Weather 4',P,'Catálogo; movement-calculator.mjs (possível integração)','Não comprovada redução global de alcance/velocidade, bloqueio de voo ou reação elétrica; revisar antes de implementar.')
mark('Animal Control','Call Animal 1|Call Animal 2|Call Animal 3',N,'Catálogo','Mestre decide animal disponível, comunicação, chegada e entrada no combate.')
mark('Animal Control','Command Animal',N,'power-rolls.mjs; Catálogo','Teste Ego situacional; ordem, comunicação e comportamento pelo Mestre.')
mark('Magic','Shield of the Seraphim',A,'elemental-shields.mjs; damage-reduction-helper.js','Proteção física de 20, concentração e absorção conforme configuração de dano excedente.')
mark('Teleportation','Teleport Blind',P,'combat/turn-tracker-core.mjs','Reserva de teleporte reconhecida; destino desconhecido e dano por materialização em sólidos não comprovados.')
mark('Telepathy','Command|Orders|Domination|Control Emotion|Control Group Emotion|Sway Emotion|Memory Blip|Edit Memory',P,'power-rolls.mjs; Catálogo','Rolagem/efeitos genéricos quando existentes; vínculo, resistência, duração e consequências específicas requerem revisão.')
mark('Phasing','Partial Phase|Phase Walk|Phase Other|Phase Object',P,'native-priority-lot3.mjs (Phase Self)','Não demonstrada integração individual de passagem, alvo/objeto e tangibilidade seletiva.')
mark('Plasticity','Slip Free',P,'power-conditions.mjs (condições); Catálogo','Imunidade a Agarrado/Imobilizado requer verificação do resolvedor de condições.')
mark('Teleportation','Swap Places|Swap Items|Swap Status|Teleport Other|Teleport Together|Teleport Object|Teleportal',P,'power-rolls.mjs; combat/turn-tracker-core.mjs; Catálogo','Testes situacionais quando existentes; troca/retorno, deslocamento de terceiros, objetos e portais não comprovados para o poder específico.')
# Scope and identity guard for curated rows.
assert set(manual)<={(i['system']['powerSet'],i['name']) for i in items},set(manual)-{(i['system']['powerSet'],i['name']) for i in items}
# Registry is older than lot 19; statuses are evidence of routing, not coverage.
# Treat active/legacy attacks as assisted if their concrete resolver is known,
# and partial registry entries as partial unless explicitly upgraded above.
complete_handlers={'physical-edge','do-this-all-day','regain-focus','attack-stance'}
assisted_handlers={'anger','heal','lucky-me','real-jinx','scoped-reaction','focused-strike','combat-trickery','energy-absorption','shield-concentration-dr','danger-sense','power-roll-condition','power-roll-existing','passive-movement','generic-focus-damage'}
# Broad attacks may have special effects not proven by a normal attack.
# Mark only dedicated condition/damage rows as assisted if mapping supports them.
files=[ROOT/'multiverse-d616.mjs',*sorted((ROOT/'scripts').rglob('*.mjs')), *sorted((ROOT/'scripts').rglob('*.js'))]
exclude=('registry-data','catalog-audit','power-vfx','native-action-hud','automation-library','system-diagnostics','chat-power-details','hover-tooltips','diagnostic-center')
code={str(f.relative_to(ROOT)):f.read_text(errors='replace') for f in files if not any(e in str(f) for e in exclude)}
tests={f.name:f.read_text(errors='replace') for f in (ROOT/'tests').glob('*.test.mjs')}
clean=lambda v:re.sub(r'\s+',' ',html.unescape(re.sub(r'<[^>]*>',' ',str(v or '')))).strip()
rows=[]
for i in sorted(items,key=lambda x:(x['system']['powerSet'],x['name'],x['_id'])):
 s=i['system'];p=pack[i['_id']]; n=i['name']; ps=s['powerSet']; key=(ps,n); rt=rolls[i['_id']]; roll=rt['roll']; reg=regs.get(i['_id'],{}); h=reg.get('handlerId',''); rs=reg.get('status','')
 rx=re.compile(r'''["'`]'''+re.escape(n)+r'''["'`]''')
 refs=[f for f,t in code.items() if rx.search(t)]
 testrefs=[f for f,t in tests.items() if rx.search(t)]
 transfer=sum(1 for eid in p.get('effects',[]) if (e:=entries.get(f"!items.effects!{p['_id']}.{eid}",{})).get('transfer') and not e.get('disabled'))
 mechanisms=[]
 if roll['canRoll']:mechanisms.append(('Ataque' if roll['attack'] else 'Teste')+': '+str(roll['ability'])+(' vs '+str(roll['attackTarget']) if roll['attackTarget'] else (' TN '+str(roll['targetNumber']) if roll['targetNumber'] else '')))
 if rt['conditions'] is not None:mechanisms.append('Mapa de condições')
 if rt['damageFactor']:mechanisms.append('Fator de dano')
 if transfer:mechanisms.append(f'{transfer} ActiveEffect(s) transferível(is)')
 if h:mechanisms.append('Registro: '+h)
 if key in manual:status,evidence,note=manual[key]; confidence='Revisão direcionada'
 elif h in complete_handlers and rs=='native-active':status=C;evidence='native-power-registry-data.mjs; '+('; '.join(refs[:4]) or 'native-power-automations.mjs');note='Controlador nativo dedicado; confirmar situações e opções da Central no Foundry.';confidence='Registro nativo + revisão estática'
 elif h in assisted_handlers:status=A;evidence='native-power-registry-data.mjs; '+('; '.join(refs[:4]) or 'native-power-automations.mjs');note='Mecanismo dedicado/legado identificado; condições situacionais e elegibilidade exigem Mestre. Conferir efeitos secundários individualmente.';confidence='Registro nativo + revisão estática'
 elif rt['conditions'] or rt['damageFactor']:status=P;evidence='power-conditions.mjs; power-fantastic-damage.mjs; power-rolls.mjs';note='Efeitos/dano reconhecidos; cobertura de todos os gatilhos, alvos e efeitos secundários não demonstrada.';confidence='Mapeamento executável'
 elif reg:status=P;evidence='native-power-registry-data.mjs';note='Registro '+rs+' / '+h+'; cobertura integral não demonstrada. Verificar regras específicas e configuração.';confidence='Registro nativo'
 elif transfer:status=P;evidence='ActiveEffects do compêndio';note='Efeito transferível presente; conferir todos os benefícios, custos, condições e duração do texto.';confidence='Metadados executáveis'
 else:status=P;evidence='power-rolls.mjs; combat/turn-tracker-core.mjs' if roll['canRoll'] else 'Catálogo; nenhuma integração dedicada comprovada';note='Somente resolução genérica identificada; revisar efeito específico do poder.' if roll['canRoll'] else 'Não comprovada automação dedicada; avaliar viabilidade do efeito e confirmar se há controlador indireto.';confidence='Triagem conservadora'
 differences=[f for f in ['name','powerSet','prerequisites','action','trigger','duration','range','cost','effect'] if clean(i.get(f) if f=='name' else s.get(f))!=clean(p.get(f) if f=='name' else p['system'].get(f))]
 rows.append({'Power Set':ps,'Poder':n,'ID':i['_id'],'Classificação':status,'Base da classificação':confidence,'Ação catálogo':clean(s.get('action')),'Focus catálogo':clean(s.get('cost')),'Duração':clean(s.get('duration')),'Alcance':clean(s.get('range')),'Pré-requisitos':clean(s.get('prerequisites')),'Classificador de ação':rt['action']['kind'],'Recursos identificados':', '.join(rt['action'].get('resources',[])),'Mecanismos objetivos':'; '.join(mechanisms),'Status do registro nativo':rs,'Handler':h,'Evidência principal':evidence,'Limite / próximo passo':note,'Referências textuais no código (indícios)':'; '.join(refs),'Testes com menção literal (indícios)':'; '.join(testrefs),'Divergências catálogo/pack':'; '.join(differences),'Efeito no catálogo':clean(s.get('effect'))})
assert len(rows)==398 and len({r['ID'] for r in rows})==398
out=OUT/'lot20-power-coverage-v252.csv'
with out.open('w',encoding='utf-8-sig',newline='') as f:w=csv.DictWriter(f,fieldnames=rows[0].keys(),delimiter=';');w.writeheader();w.writerows(rows)
counts=Counter(r['Classificação'] for r in rows); sets=defaultdict(Counter)
for r in rows:sets[r['Power Set']][r['Classificação']]+=1
summary={'base':'0.2.251','release':'0.2.252','total':len(rows),'classification':dict(counts),'bySet':{k:dict(v) for k,v in sets.items()},'registry':dict(Counter(x['status'] for x in regs.values())),'runtime':runtime['catalog'],'divergentRecords':sum(bool(r['Divergências catálogo/pack']) for r in rows),'reviewBasis':dict(Counter(r['Base da classificação'] for r in rows))}
(OUT/'lot20-power-summary-v252.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2)+'\n')
print(json.dumps(summary,ensure_ascii=False,indent=2))
