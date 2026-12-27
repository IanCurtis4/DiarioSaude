# Alimentos, condições de saúde, plano e modo híbrido

Tudo fica na aba **Saúde** e funciona sem internet. O conteúdo é educativo: não é diagnóstico nem prescrição.

## Por que ETL primeiro e internet só como complemento

| Fonte | O que oferece | Situação |
| --- | --- | --- |
| TACO, 4ª ed. (NEPA/UNICAMP), [origem dos arquivos](../data/raw/FONTES.md) | 597 alimentos brasileiros. Permite reprodução citando a fonte | **Usada**, dentro do app |
| IBGE, POF 2008-2009 | Peso de medidas caseiras (colher, concha, unidade) | **Usada**, dentro do app |
| [Open Food Facts](https://openfoodfacts.github.io/openfoodfacts-server/api) | Produtos industrializados por código de barras, sem chave. Licença ODbL, limite de 15 consultas por minuto | **Usada**, opcional |
| [TBCA (USP)](https://agencia.fapesp.br/59305) | Mais de 6 mil alimentos brasileiros | Não usada: não encontramos API nem licença de reúso. Vale pedir autorização à USP |
| [USDA FoodData Central](https://fdc.nal.usda.gov/api-guide) | Base americana em domínio público | Não usada: exige chave privada, que não pode ficar num app sem servidor, e está em inglês. Pode entrar pelo ETL |

- **ETL** (`npm run etl`): lê `data/`, padroniza, classifica, valida e grava `src/data/foods.json`. O app copia para o banco do aparelho na primeira abertura.
- **ELT** (`src/foods/online.ts`): a resposta da internet é guardada como veio em `rawImports` e só depois vira alimento. Se a transformação melhorar (`TRANSFORM_VERSION`), o app refaz sem baixar de novo.

`data/fontes/alimentos-proprios.csv` é o começo do banco próprio: uma linha por alimento, com fonte obrigatória. Grupos aceitos: as chaves de `GROUP_LABEL` em `src/foods/groups.ts`.

## Como o app decide o que indicar

1. Cada alimento tem características (`doce`, `gluten`, `peixe`…), descobertas pelo nome em `src/foods/classify.ts`, e nutrientes por 100 g.
2. Cada condição tem regras: evitar, moderar ou preferir, por característica, nutriente ou nome.
3. Quando duas condições discordam, vale a mais cautelosa, e o app mostra os dois motivos.
4. As regras de evitar e moderar também geram avisos na tela Hoje quando a pessoa registra aquele alimento.

Cada regra mostra a fonte e a força da evidência: diretriz ou entidade médica, evidência limitada, saúde em geral, ou cadastrada pela pessoa. Isso importa principalmente em herpes, candidíase e psoríase, em que várias "dietas" populares têm pouco apoio científico.

As fontes de cada condição estão em `src/health/seed.ts` e aparecem no app em **Condições → Ver indicações e cuidados**. **Antes de divulgar o app, peça a um nutricionista ou médico para revisar esse arquivo.**

Limites de "alto em" sódio e gordura saturada: rótulo da Anvisa (IN 75/2020). Destaque de benefícios: critério do app, a partir de 15% do valor diário em 100 g.

## Plano para emagrecer

- Gasto em repouso por Mifflin-St Jeor, multiplicado pelo nível de atividade.
- Corte de até 500 kcal por dia (250 se o peso já é saudável), nunca abaixo de 1.200 kcal (1.500 a partir de 114 kg), conforme o [Endotext](https://www.ncbi.nlm.nih.gov/books/NBK278952/). Para homens o app usa 1.500 como margem extra de segurança.
- Cardápio de 7 dias com alimentos da TACO, sem o que as condições mandam evitar nem o que a pessoa apagou do catálogo.
- Atividade que sobe até pelo menos 150 minutos por semana, com força em 2 dias, e uma rotina entre a hora de acordar e a de dormir.

O app **não calcula corte de calorias** para menores de 18 anos, gestantes e lactantes, quem tem doença renal ou histórico de transtorno alimentar, quem usa insulina ou remédio que baixa a glicose, nem quando o peso ou a meta ficam abaixo da faixa saudável. Nesses casos ele explica o motivo e indica um profissional.

## Recursos do aparelho

`src/resources/resources.ts` mede internet, economia de dados, memória, espaço, microfone, WebGPU, instalação e proteção dos dados. A partir disso liga, limita ou desliga cada recurso. A tela **Recursos** diz o que está ligado, por quê e como resolver; a tela Hoje avisa só quando algo muda.

A consulta pela internet vem desligada, porque é a única função que envia algo para fora (só o número do código de barras).

## Ideias para as próximas etapas

1. Restaurar o backup (hoje dá para exportar, mas não para importar tudo de volta).
2. Ler o código de barras com a câmera.
3. Ligar o que a pessoa fala ("comi duas conchas de feijão") ao catálogo, para somar calorias e fibras do dia.
4. Lista de compras da semana a partir do cardápio.
5. Registrar medições de pressão e glicose, com gráfico para levar à consulta.
