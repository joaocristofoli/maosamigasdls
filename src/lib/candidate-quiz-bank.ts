export type CandidateQuizType = 'CUIDADOR' | 'TECNICO_ENFERMAGEM' | 'ENFERMEIRO'

export interface CandidateQuizOption {
  key: 'a' | 'b' | 'c' | 'd'
  text: string
}

export interface CandidateQuizQuestion {
  key: string
  prompt: string
  options: CandidateQuizOption[]
  correctOptionKey: CandidateQuizOption['key']
  explanation: string
}

const QUIZ_BANK: Record<CandidateQuizType, CandidateQuizQuestion[]> = {
  CUIDADOR: [
    {
      key: 'cuidador-1',
      prompt: 'Um idoso engasga durante a refeição e não consegue tossir. Qual a primeira conduta?',
      options: [
        { key: 'a', text: 'Oferecer bastante água para empurrar o alimento e desobstruir' },
        { key: 'b', text: 'Colocar o dedo na garganta para puxar o alimento manualmente' },
        { key: 'c', text: 'Aplicar 5 tapas nas costas seguidos de 5 compressões abdominais (Heimlich), alternando até desobstruir' },
        { key: 'd', text: 'Deitar o idoso de barriga para baixo e pressionar as costas com as duas mãos' },
      ],
      correctOptionKey: 'c',
      explanation: 'Segundo a OMS e a Cruz Vermelha Internacional, o protocolo para obstrução grave de via aérea em adultos conscientes é alternar 5 golpes nas costas (entre as escápulas, com a pessoa inclinada para frente) com 5 compressões abdominais (manobra de Heimlich). Oferecer líquidos piora a obstrução. Introduzir o dedo às cegas pode empurrar o corpo estranho ainda mais para dentro.',
    },
    {
      key: 'cuidador-2',
      prompt: 'Idoso apresenta boca torta, fala enrolada e fraqueza em um braço de início súbito. Qual a conduta?',
      options: [
        { key: 'a', text: 'Esperar 30 minutos para ver se melhora sozinho' },
        { key: 'b', text: 'Dar AAS (aspirina) imediatamente para afinar o sangue' },
        { key: 'c', text: 'Acionar imediatamente o SAMU (192), manter o idoso em segurança e anotar o horário em que os sintomas começaram' },
        { key: 'd', text: 'Pedir para o idoso dormir um pouco, porque pode ser apenas cansaço' },
      ],
      correctOptionKey: 'c',
      explanation: 'Esses são sinais clássicos de suspeita de AVC, como alteração da fala, fraqueza em um lado do corpo e confusão súbita. A conduta correta é chamar ajuda imediatamente, porque quanto mais rápido o atendimento, maior a chance de recuperação e menor o risco de sequelas. O cuidador não deve medicar por conta própria, e dar AAS pode ser perigoso se o AVC for hemorrágico.',
    },
    {
      key: 'cuidador-3',
      prompt: 'PA de 180x110 mmHg em idoso sem sintomas. O que fazer?',
      options: [
        { key: 'a', text: 'Dar o anti-hipertensivo dele em dose dobrada para baixar mais rápido' },
        { key: 'b', text: 'Pedir que ele caminhe pela casa para ajudar a baixar a pressão' },
        { key: 'c', text: 'Manter em repouso, não medicar por conta própria e comunicar imediatamente o enfermeiro ou familiar responsável' },
        { key: 'd', text: 'Colocar os pés do idoso de molho em água bem quente para dilatar os vasos' },
      ],
      correctOptionKey: 'c',
      explanation: 'O cuidador não tem competência legal para administrar ou ajustar medicações (Lei 7.498/86). Dose dobrada pode causar hipotensão grave. Exercício com PA tão elevada é arriscado. Água quente nos pés não é conduta baseada em evidência. A conduta correta é repouso e acionar quem pode tomar decisão clínica.',
    },
    {
      key: 'cuidador-4',
      prompt: 'De quanto em quanto tempo deve ser feita a mudança de decúbito em paciente acamado?',
      options: [
        { key: 'a', text: 'A cada 4 horas, se o colchão for de boa qualidade' },
        { key: 'b', text: 'A cada 2 horas' },
        { key: 'c', text: 'A cada 6 horas, alternando lado esquerdo e direito' },
        { key: 'd', text: 'Apenas 3 vezes ao dia, de manhã, tarde e noite' },
      ],
      correctOptionKey: 'b',
      explanation: 'A NPUAP/EPUAP e o Ministério da Saúde recomendam reposicionamento a cada 2 horas, 24 horas por dia. Colchão especial complementa, mas nunca substitui a mudança. Intervalos de 4h ou 6h são insuficientes e aumentam drasticamente o risco de lesão.',
    },
    {
      key: 'cuidador-5',
      prompt: 'Idoso diabético com tremores, suor frio e confusão mental. O que suspeitar e o que fazer?',
      options: [
        { key: 'a', text: 'Hiperglicemia; não dar comida e oferecer bastante água até normalizar' },
        { key: 'b', text: 'Hipoglicemia; oferecer algo doce (suco, água com açúcar) se consciente; se inconsciente, não dar nada via oral e chamar o SAMU (192)' },
        { key: 'c', text: 'AVC; deitar o idoso e colocar uma colher na boca para proteger a língua' },
        { key: 'd', text: 'Desidratação severa; dar 1 litro de água de uma vez e observar' },
      ],
      correctOptionKey: 'b',
      explanation: 'A tríade de Whipple — sintomas adrenérgicos, glicemia baixa e melhora após glicose — define hipoglicemia. A SBD e a OMS orientam carboidrato de rápida absorção por via oral se consciente. Colocar objetos na boca é contraindicado em qualquer situação. Suspender alimento na hipoglicemia piora o quadro.',
    },
    {
      key: 'cuidador-6',
      prompt: 'Quais os sinais de desidratação em um idoso?',
      options: [
        { key: 'a', text: 'Pele avermelhada e quente, urina abundante e clara, muita fome' },
        { key: 'b', text: 'Inchaço nos pés, excesso de saliva e vontade constante de urinar' },
        { key: 'c', text: 'Boca seca, olhos fundos, sinal da prega (turgor diminuído), urina escura e em pouca quantidade, confusão mental e sonolência' },
        { key: 'd', text: 'Pele úmida e pegajosa, diarreia constante e excesso de suor' },
      ],
      correctOptionKey: 'c',
      explanation: 'A OMS define esses como sinais clínicos clássicos de desidratação. Urina abundante e clara é sinal de boa hidratação (oposto). Inchaço nos pés sugere retenção hídrica, não falta de água. No idoso, a combinação de mucosa seca, oligúria e alteração de consciência é altamente sugestiva.',
    },
    {
      key: 'cuidador-7',
      prompt: 'Idoso com sonda nasoenteral vomita durante a dieta. Qual a conduta?',
      options: [
        { key: 'a', text: 'Aumentar a velocidade da dieta para terminar logo e reduzir o desconforto' },
        { key: 'b', text: 'Elevar a cabeceira e reiniciar a dieta normalmente em 5 minutos' },
        { key: 'c', text: 'Pausar a dieta imediatamente, posicionar o idoso em decúbito lateral (de lado) para evitar aspiração e comunicar o enfermeiro' },
        { key: 'd', text: 'Aspirar a sonda com força para esvaziar o estômago e continuar a dieta' },
      ],
      correctOptionKey: 'c',
      explanation: 'Vômito durante dieta enteral indica intolerância ou complicação. A ASPEN e o Ministério da Saúde indicam suspensão imediata. Aumentar a velocidade é o oposto do correto. O decúbito lateral protege a via aérea. A decisão de reiniciar é do enfermeiro ou médico, não do cuidador.',
    },
    {
      key: 'cuidador-8',
      prompt: 'Por que um idoso nunca deve ser alimentado totalmente deitado (0°)?',
      options: [
        { key: 'a', text: 'Porque causa gases e dor abdominal intensa' },
        { key: 'b', text: 'Porque a posição deitada faz a pressão arterial subir muito durante a refeição' },
        { key: 'c', text: 'Pelo risco de broncoaspiração, que pode causar pneumonia aspirativa grave e até óbito; a cabeceira deve estar elevada a pelo menos 30-45 graus' },
        { key: 'd', text: 'Porque prejudica a mastigação e o idoso pode morder a própria língua' },
      ],
      correctOptionKey: 'c',
      explanation: 'A OMS e as diretrizes de nutrição recomendam cabeceira a 30-45° durante e por 30 minutos após alimentação. A pneumonia aspirativa é uma das principais causas de morte em idosos. As demais alternativas mencionam desconfortos menores ou situações irreais — o risco central é a aspiração pulmonar.',
    },
    {
      key: 'cuidador-9',
      prompt: 'Ao levantar da cama, o idoso relata tontura e escurecimento da visão. O que acontece e o que fazer?',
      options: [
        { key: 'a', text: 'Labirintite aguda; deitar e não permitir que se levante até o médico chegar' },
        { key: 'b', text: 'Hipotensão postural (ortostática); sentá-lo, esperar estabilizar e levantá-lo em etapas: deitar → sentar → em pé, gradualmente' },
        { key: 'c', text: 'Pressão muito alta; medir a PA e dar o remédio dele imediatamente' },
        { key: 'd', text: 'Fraqueza por falta de comida; oferecer uma refeição completa antes de tentar de novo' },
      ],
      correctOptionKey: 'b',
      explanation: 'Hipotensão ortostática (queda de ≥20 mmHg na PAS ao mudar de posição) é extremamente comum em idosos, especialmente em uso de anti-hipertensivos. Levantar em etapas é a recomendação padrão. O cuidador nunca deve administrar medicação por conta própria. Atribuir a fome sem avaliação é conduta sem fundamento.',
    },
    {
      key: 'cuidador-10',
      prompt: 'Durante uma crise convulsiva, qual é a conduta correta do cuidador?',
      options: [
        { key: 'a', text: 'Segurar os braços e pernas do idoso para a crise parar mais rápido' },
        { key: 'b', text: 'Colocar uma colher ou pano na boca para ele não morder a língua' },
        { key: 'c', text: 'Proteger a cabeça, afastar objetos ao redor, virar de lado se possível, não colocar nada na boca e observar o tempo da crise' },
        { key: 'd', text: 'Dar água assim que os tremores começarem para ele se recuperar' },
      ],
      correctOptionKey: 'c',
      explanation: 'Na convulsão, o mais importante é proteger contra lesões e manter a via aérea segura. As orientações de primeiros socorros recomendam afastar objetos, proteger a cabeça, virar a pessoa de lado quando possível e não colocar nada na boca nem tentar conter os movimentos à força. Também é importante marcar o tempo da crise; deve-se chamar emergência se durar mais de 5 minutos, se houver outra crise em seguida, dificuldade para respirar ou lesão.',
    },
  ],
  TECNICO_ENFERMAGEM: [
    {
      key: 'tecnico-1',
      prompt: 'Qual o local correto para injeção intramuscular no glúteo e por quê?',
      options: [
        { key: 'a', text: 'Centro da nádega, bem no meio, pois é onde tem mais músculo' },
        { key: 'b', text: 'Quadrante inferior próximo à dobra da nádega, onde a agulha penetra melhor' },
        { key: 'c', text: 'Quadrante superior lateral externo da região glútea, para evitar lesão do nervo ciático e vasos importantes' },
        { key: 'd', text: 'Quadrante superior interno (medial), pois a absorção do medicamento é mais rápida' },
      ],
      correctOptionKey: 'c',
      explanation: 'Potter & Perry, Brunner & Suddarth e os manuais do COREN definem o quadrante superior lateral externo como local seguro para via dorsoglútea. O centro da nádega é exatamente onde passa o nervo ciático. O quadrante inferior tem pouca massa muscular. Atualmente, a região ventroglútea (Hochstetter) é considerada a mais segura.',
    },
    {
      key: 'tecnico-2',
      prompt: 'Qual a diferença entre assepsia e antissepsia?',
      options: [
        { key: 'a', text: 'São a mesma coisa, só mudam de nome dependendo do autor' },
        { key: 'b', text: 'Assepsia é limpeza com água e sabão; antissepsia é ferver os instrumentos' },
        { key: 'c', text: 'Assepsia serve para pele de pacientes; antissepsia para limpar superfícies e bancadas' },
        { key: 'd', text: 'Assepsia é o conjunto de medidas para impedir a entrada de microrganismos (ambiente, material estéril); antissepsia é a redução de microrganismos em tecidos vivos (ex.: álcool 70% na pele)' },
      ],
      correctOptionKey: 'd',
      explanation: 'A OMS distingue claramente os conceitos. Assepsia = prevenção de contaminação (técnica estéril). Antissepsia = agentes antimicrobianos em tecido vivo. A alternativa C inverte os conceitos. Ferver instrumentos não é antissepsia nem esterilização adequada.',
    },
    {
      key: 'tecnico-3',
      prompt: 'Paciente com soro IV apresenta edema, dor e frialdade no local da punção. O que é e o que fazer?',
      options: [
        { key: 'a', text: 'Reação alérgica ao soro; apenas reduzir a velocidade e observar' },
        { key: 'b', text: 'Flebite; manter o mesmo acesso, só trocar o soro por outro' },
        { key: 'c', text: 'Infiltração (extravasamento); interromper a infusão, retirar o acesso, aplicar compressa conforme protocolo, registrar e puncionar novo acesso em outro local' },
        { key: 'd', text: 'Entupimento do cateter; forçar o soro com uma seringa para desobstruir e continuar' },
      ],
      correctOptionKey: 'c',
      explanation: 'A INS e o COREN definem infiltração como extravasamento de solução para o tecido subcutâneo. Sinais: edema, dor, frialdade, palidez. Na flebite, os sinais são calor, rubor e cordão endurecido — quadro diferente. Forçar soro em acesso comprometido pode causar lesão tecidual grave. A conduta é sempre descontinuar.',
    },
    {
      key: 'tecnico-4',
      prompt: 'Quais são os 9 certos da administração segura de medicamentos?',
      options: [
        { key: 'a', text: 'Paciente, medicamento, dose, via, hora, registro, validade, receita e assinatura' },
        { key: 'b', text: 'Paciente, medicamento, dose, via, hora, diluição, frequência, indicação e diagnóstico' },
        { key: 'c', text: 'Paciente certo, medicamento certo, dose certa, via certa, hora certa, registro certo, orientação certa, forma certa e resposta certa' },
        { key: 'd', text: 'Paciente, medicamento, dose, via, hora, registro, frequência, compatibilidade e fabricante' },
      ],
      correctOptionKey: 'c',
      explanation: 'O Ministério da Saúde (Protocolo de Segurança na Prescrição, Uso e Administração de Medicamentos, 2013) e o COFEN adotam os 9 certos. "Orientação" = direito do paciente saber o que recebe. "Forma" = apresentação farmacêutica correta. "Resposta" = monitorar o efeito. As alternativas erradas misturam itens que não fazem parte do protocolo (fabricante, diagnóstico, receita).',
    },
    {
      key: 'tecnico-5',
      prompt: 'Sinais vitais: quais são os 4 clássicos e qual é reconhecido como o 5º sinal vital?',
      options: [
        { key: 'a', text: 'PA, FC, FR, temperatura e glicemia capilar' },
        { key: 'b', text: 'PA, FC, FR, temperatura e nível de consciência (Glasgow)' },
        { key: 'c', text: 'Os 4 clássicos: PA, FC, FR e temperatura. A dor é reconhecida como o 5º sinal vital' },
        { key: 'd', text: 'PA, FC, temperatura, saturação de oxigênio e débito urinário' },
      ],
      correctOptionKey: 'c',
      explanation: 'OMS, Porto e Brunner & Suddarth definem os 4 sinais vitais clássicos. A dor foi reconhecida como 5º sinal vital pela Joint Commission e adotada pelo Ministério da Saúde do Brasil. Glicemia capilar, Glasgow, SpO2 e débito urinário são parâmetros importantes de monitorização, mas não são classificados como sinais vitais.',
    },
    {
      key: 'tecnico-6',
      prompt: 'Paciente com sonda vesical apresenta urina turva, odor fétido e febre. O que suspeitar e fazer?',
      options: [
        { key: 'a', text: 'Desidratação; o principal é dar mais soro na veia e esperar clarear' },
        { key: 'b', text: 'Problema no material da sonda; trocar imediatamente por uma de outro tamanho' },
        { key: 'c', text: 'Urina concentrada por pouca água; apenas aumentar a hidratação oral sem comunicar ninguém' },
        { key: 'd', text: 'Infecção do trato urinário associada a cateter (ITU-AC); comunicar o enfermeiro, registrar características da urina, monitorar temperatura e sinais vitais' },
      ],
      correctOptionKey: 'd',
      explanation: 'A ANVISA (2017) e a OMS identificam urina turva, odor fétido e febre como sinais clássicos de ITU-AC. O técnico não troca sonda por conta própria sem prescrição. Apenas hidratar sem comunicar a equipe atrasa o diagnóstico e tratamento.',
    },
    {
      key: 'tecnico-7',
      prompt: 'Sequência correta de paramentação para precaução de contato?',
      options: [
        { key: 'a', text: 'Calçar luvas primeiro → depois vestir avental → por último higienizar as mãos' },
        { key: 'b', text: 'Vestir avental → calçar luvas → lavar as mãos ao sair' },
        { key: 'c', text: 'Higienizar as mãos → vestir avental → calçar luvas (por último, cobrindo o punho do avental)' },
        { key: 'd', text: 'Colocar máscara → calçar luvas → vestir avental' },
      ],
      correctOptionKey: 'c',
      explanation: 'A OMS estabelece: higiene das mãos primeiro (base de toda precaução), avental em seguida, luvas por último cobrindo os punhos. Calçar luvas antes de lavar as mãos contamina as luvas. Máscara não é item de precaução de contato (é de precaução respiratória por gotículas ou aerossóis). A desparamentação é na ordem inversa.',
    },
    {
      key: 'tecnico-8',
      prompt: 'Técnico observa ferida com secreção esverdeada, odor fétido e necrose. Pode decidir o tipo de cobertura sozinho?',
      options: [
        { key: 'a', text: 'Sim, basta usar soro fisiológico e gaze que serve para qualquer ferida' },
        { key: 'b', text: 'Sim, desde que ele já tenha bastante experiência com curativos' },
        { key: 'c', text: 'Sim, ele escolhe a cobertura e depois avisa o enfermeiro no final do plantão' },
        { key: 'd', text: 'Não. A avaliação da ferida e a prescrição da cobertura são competências privativas do enfermeiro. O técnico comunica, registra e aguarda prescrição' },
      ],
      correctOptionKey: 'd',
      explanation: 'A Resolução COFEN 567/2018 define que avaliação, classificação e prescrição de coberturas são atos privativos do enfermeiro. O técnico executa conforme prescrição. "Experiência" não substitui competência legal. Comunicar no final do plantão atrasa a conduta e pode agravar a lesão.',
    },
    {
      key: 'tecnico-9',
      prompt: 'Posição para medicação via sonda nasoenteral e cuidados antes e depois?',
      options: [
        { key: 'a', text: 'Deitado completamente para o medicamento descer mais rápido pela sonda' },
        { key: 'b', text: 'Cabeceira a 15 graus; lavar com apenas 5 ml de água antes e nada depois' },
        { key: 'c', text: 'Cabeceira a 30-45 graus; verificar posicionamento e lavar com 20-30 ml de água antes; lavar novamente depois para evitar obstrução e interação medicamentosa' },
        { key: 'd', text: 'Sentado a 90 graus; antes e depois só passar ar na sonda com seringa vazia' },
      ],
      correctOptionKey: 'c',
      explanation: 'A ASPEN e o Ministério da Saúde recomendam cabeceira a 30-45° para prevenir aspiração. Lavagem com 20-30 ml antes e depois garante permeabilidade. Deitar completamente aumenta risco de aspiração pulmonar. Cabeceira a 15° é insuficiente. Passar apenas ar não limpa resíduos de medicamento.',
    },
    {
      key: 'tecnico-10',
      prompt: 'Paciente pós-operatório com edema unilateral na panturrilha, dor, calor e empastamento. O que suspeitar e qual a conduta?',
      options: [
        { key: 'a', text: 'Cãibra forte; massagear bastante a panturrilha e aplicar bolsa quente' },
        { key: 'b', text: 'Pancada durante a cirurgia; aplicar gelo e esperar passar sozinho' },
        { key: 'c', text: 'Inchaço normal do pós-operatório; apenas elevar a perna e não comunicar ninguém' },
        { key: 'd', text: 'Suspeita de trombose venosa profunda (TVP); não massagear, manter repouso, elevar o membro e comunicar ao enfermeiro imediatamente — é uma urgência' },
      ],
      correctOptionKey: 'd',
      explanation: 'Edema unilateral, dor, calor e empastamento no pós-operatório são sinais clássicos de TVP (SBA e OMS). Massagear é estritamente contraindicado pelo risco de deslocamento do trombo e embolia pulmonar. "Inchaço normal" é bilateral e discreto — unilateral com dor e calor é sinal de alarme. Diagnóstico é por Doppler venoso.',
    },
  ],
  ENFERMEIRO: [
    {
      key: 'enfermeiro-1',
      prompt: 'Paciente com edema agudo de pulmão. Posicionamento e condutas imediatas?',
      options: [
        { key: 'a', text: 'Deitar com as pernas elevadas para mandar mais sangue pro coração e melhorar a oxigenação' },
        { key: 'b', text: 'Posição de Trendelenburg para aumentar a perfusão cerebral e evitar desmaio' },
        { key: 'c', text: 'Decúbito lateral esquerdo para o pulmão direito ficar livre e respirar melhor' },
        { key: 'd', text: 'Fowler elevado com pernas pendentes (reduz retorno venoso); monitorizar SpO2, oxigenoterapia, acesso venoso calibroso, preparar diuréticos/vasodilatadores conforme prescrição e monitorar sinais vitais' },
      ],
      correctOptionKey: 'd',
      explanation: 'AHA, SBC e ESC recomendam posição sentada com pernas pendentes para reduzir a pré-carga. Elevar pernas ou Trendelenburg aumentam o retorno venoso e agravam a congestão pulmonar — exatamente o oposto do que se deseja. O objetivo é reduzir o volume que chega ao coração.',
    },
    {
      key: 'enfermeiro-2',
      prompt: 'Diferença entre SAE e Processo de Enfermagem (PE)? Quantas etapas tem o PE?',
      options: [
        { key: 'a', text: 'São a mesma coisa com nomes diferentes, com 4 etapas: histórico, diagnóstico, intervenção e avaliação' },
        { key: 'b', text: 'SAE é só pra hospital; o PE é só pra posto de saúde, com 6 etapas' },
        { key: 'c', text: 'SAE é o modelo de organização do trabalho de enfermagem como um todo; o PE é ferramenta dentro da SAE, com 5 etapas: coleta de dados, diagnóstico de enfermagem, planejamento, implementação e avaliação' },
        { key: 'd', text: 'SAE é a parte administrativa (escalas, materiais) e o PE é a parte clínica, com 3 etapas: avaliar, prescrever e evoluir' },
      ],
      correctOptionKey: 'c',
      explanation: 'A Resolução COFEN 358/2009 define o PE em 5 etapas, obrigatório em todos os ambientes de saúde. SAE engloba organização de recursos, gestão e o PE como instrumento clínico. Não são sinônimos. Não se limitam a hospital ou atenção primária. As 5 etapas são inter-relacionadas e cíclicas.',
    },
    {
      key: 'enfermeiro-3',
      prompt: 'Em PCR, quais ritmos são chocáveis e quais não? Conduta para cada?',
      options: [
        { key: 'a', text: 'Chocáveis: FV e assistolia; não chocáveis: TVSP e AESP — nos não chocáveis só faz RCP' },
        { key: 'b', text: 'Chocável: só FV; TVSP, AESP e assistolia são todos não chocáveis' },
        { key: 'c', text: 'Chocáveis: qualquer taquicardia; não chocáveis: qualquer bradicardia — dar atropina nos não chocáveis' },
        { key: 'd', text: 'Chocáveis: FV e TVSP (desfibrilação); não chocáveis: assistolia e AESP (RCP de alta qualidade + epinefrina a cada 3-5 min + investigar 5H e 5T)' },
      ],
      correctOptionKey: 'd',
      explanation: 'AHA (ACLS 2020) e SBC: FV e TVSP são os únicos chocáveis. Assistolia e AESP não respondem a choque. Atropina foi removida do protocolo de PCR desde 2010. A alternativa A inverte assistolia (não chocável) com TVSP (chocável) — erro clássico que pode custar uma vida.',
    },
    {
      key: 'enfermeiro-4',
      prompt: 'Febre, calafrios e hipotensão durante transfusão sanguínea. Conduta?',
      options: [
        { key: 'a', text: 'Só reduzir o gotejamento pela metade, dar dipirona e observar por 30 minutos' },
        { key: 'b', text: 'Interromper, desconectar a bolsa e jogar fora, e lavar o acesso com soro' },
        { key: 'c', text: 'Manter a transfusão correndo e dar anti-histamínico e corticoide ao mesmo tempo' },
        { key: 'd', text: 'Interromper imediatamente sem desconectar o equipo do acesso, manter veia com SF 0,9%, verificar sinais vitais, comunicar médico, coletar amostras, registrar e notificar o banco de sangue' },
      ],
      correctOptionKey: 'd',
      explanation: 'ANVISA (RDC 34/2014) e Guia de Hemocomponentes do MS: a bolsa e equipo não devem ser descartados — são evidência para investigação. Manter a transfusão em reação grave pode ser fatal (hemólise aguda). Reduzir gotejamento não é conduta — a transfusão deve parar completamente.',
    },
    {
      key: 'enfermeiro-5',
      prompt: 'Protocolo de Manchester — cores e tempos máximos de atendimento?',
      options: [
        { key: 'a', text: 'Vermelho — imediato; Laranja — 15 min; Amarelo — 30 min; Verde — 90 min; Azul — 180 min' },
        { key: 'b', text: 'Vermelho — 5 min; Laranja — 10 min; Amarelo — 30 min; Verde — 60 min; Azul — 120 min' },
        { key: 'c', text: 'Vermelho (emergência) — imediato; Laranja (muito urgente) — 10 min; Amarelo (urgente) — 60 min; Verde (pouco urgente) — 120 min; Azul (não urgente) — 240 min' },
        { key: 'd', text: 'Vermelho — imediato; Laranja — 10 min; Amarelo — 60 min; Verde — 180 min; Azul — sem tempo definido' },
      ],
      correctOptionKey: 'c',
      explanation: 'O Protocolo de Manchester adotado pelo MS e referência da OMS define 5 níveis com tempos fixos. Vermelho é imediato (não "5 minutos"). Os mais confundidos são Amarelo (60 min) e Verde (120 min). Azul tem limite de 240 min, não é "sem limite".',
    },
    {
      key: 'enfermeiro-6',
      prompt: 'Prescrição de enfermagem para lesão por pressão estágio 3. O que deve constar?',
      options: [
        { key: 'a', text: 'Mudança de decúbito a cada 4h, gaze seca no curativo, dieta normal e colchão comum' },
        { key: 'b', text: 'Massagear a ferida para estimular cicatrização, trocar curativo 1x por semana' },
        { key: 'c', text: 'Deixar a ferida aberta e exposta ao ar para secar, com mudança de posição 3x ao dia' },
        { key: 'd', text: 'Mudança de decúbito a cada 2h, cobertura conforme avaliação, frequência de troca definida, proteção de proeminências, dieta hiperproteica, colchão de redistribuição de pressão e registro fotográfico com mensuração' },
      ],
      correctOptionKey: 'd',
      explanation: 'NPUAP/EPUAP e MS: estágio 3 = perda total da espessura da pele. Mudança a cada 2h (não 4h), superfície de redistribuição, suporte hiperproteico. Massagear ferida é contraindicado. Expor ao ar contradiz o princípio de cicatrização em meio úmido. Gaze seca sem cobertura adequada atrasa a cicatrização.',
    },
    {
      key: 'enfermeiro-7',
      prompt: 'Diabético tipo 1 com glicemia 450, hálito cetônico e respiração de Kussmaul. Diagnóstico e cuidados?',
      options: [
        { key: 'a', text: 'Coma hiperosmolar; hidratar com soro glicosado 5% e esperar a glicemia cair sozinha' },
        { key: 'b', text: 'Cetoacidose; dar insulina NPH subcutânea, oferecer suco e monitorar de longe' },
        { key: 'c', text: 'Hiperglicemia simples; aplicar insulina conforme a escala e reavaliar em 4 horas' },
        { key: 'd', text: 'Cetoacidose diabética (CAD); acesso calibroso, SF 0,9%, glicemia capilar horária, insulina regular IV, monitorar potássio, balanço hídrico rigoroso e nível de consciência' },
      ],
      correctOptionKey: 'd',
      explanation: 'SBD, ADA e OMS: CAD = hiperglicemia + cetose + acidose. Kussmaul é compensação respiratória da acidose. Soro glicosado em hiperglicemia é contraditório. Insulina NPH subcutânea não tem ação rápida suficiente para CAD — usa-se regular IV em bomba. Monitorar potássio é crítico porque a insulina desloca K+ para dentro da célula, risco de arritmia.',
    },
    {
      key: 'enfermeiro-8',
      prompt: 'Legislação do exercício profissional da enfermagem e atividades privativas do enfermeiro?',
      options: [
        { key: 'a', text: 'Lei 8.080/90 (Lei do SUS); privativas: todo procedimento de alta complexidade e receitar medicamentos' },
        { key: 'b', text: 'Resolução COFEN 564/2017 (Código de Ética); privativas: todos os procedimentos invasivos sem exceção' },
        { key: 'c', text: 'Lei 7.498/86 regulamentada pelo Decreto 94.406/87; privativas: consulta de enfermagem, prescrição da assistência, cuidados a pacientes graves, cuidados de maior complexidade e gestão da equipe' },
        { key: 'd', text: 'Lei 7.498/86; privativas: apenas gestão de equipe e assinatura de escalas' },
      ],
      correctOptionKey: 'c',
      explanation: 'Lei 7.498/86 é o marco legal. COFEN 564/2017 é o Código de Ética, não a regulamentação do exercício. Lei 8.080 é do SUS. Enfermeiro não prescreve medicamentos (exceto em protocolos específicos do MS). A alternativa D é muito restritiva — as privativas vão muito além de gestão.',
    },
    {
      key: 'enfermeiro-9',
      prompt: 'Dimensionamento para 30 leitos de cuidados intermediários. Resolução, horas/paciente/dia e % de enfermeiros?',
      options: [
        { key: 'a', text: 'COFEN 543/2017; 4 horas/paciente/dia com 20% de enfermeiros' },
        { key: 'b', text: 'COFEN 543/2017; 6 horas/paciente/dia com 52% de enfermeiros' },
        { key: 'c', text: 'COFEN 543/2017; 6 horas/paciente/dia com mínimo de 33% de enfermeiros' },
        { key: 'd', text: 'COFEN 543/2017; 10 horas/paciente/dia com 42% de enfermeiros' },
      ],
      correctOptionKey: 'c',
      explanation: 'Resolução COFEN 543/2017: cuidados mínimos = 4h/33%, intermediários = 6h/33%, semi-intensivos = 10h/42%, intensivos = 18h/52%. A alternativa A usa valores de cuidados mínimos. A alternativa B mistura horas de intermediário com % de intensivo. A alternativa D usa valores de semi-intensivo.',
    },
    {
      key: 'enfermeiro-10',
      prompt: 'Paciente com FAV no MSE para hemodiálise. Cuidados de enfermagem?',
      options: [
        { key: 'a', text: 'Pode aferir PA nesse braço desde que use manguito mais largo para não comprimir a fístula' },
        { key: 'b', text: 'Pode coletar sangue em veia do mesmo braço, desde que seja longe da FAV' },
        { key: 'c', text: 'Verificar o frêmito apenas uma vez por semana e deixar o paciente usar o braço normalmente' },
        { key: 'd', text: 'Não aferir PA, não puncionar, não coletar sangue, não garrotear nesse membro; verificar frêmito/thrill diariamente; orientar a não dormir sobre o braço e não carregar peso; observar sinais de trombose (ausência de frêmito)' },
      ],
      correctOptionKey: 'd',
      explanation: 'SBN e KDOQI: nenhuma punção, garrotagem ou aferição de PA no membro da FAV. Mesmo coletar "longe" da fístula é proibido — qualquer compressão pode comprometer o acesso. Frêmito deve ser verificado diariamente (não semanalmente). Ausência de frêmito = trombose = emergência vascular.',
    },
  ],
}

export function hasQuizForProfessionalType(type: string): type is CandidateQuizType {
  return type === 'CUIDADOR' || type === 'TECNICO_ENFERMAGEM' || type === 'ENFERMEIRO'
}

export function getQuizQuestionsForProfessionalType(type: string) {
  if (!hasQuizForProfessionalType(type)) {
    return null
  }

  return QUIZ_BANK[type]
}
