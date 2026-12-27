# Dados brutos (não editar à mão)

| Arquivo | Conteúdo | Fonte original | Uso permitido |
| --- | --- | --- | --- |
| `taco-4ed-composicao.csv` | 597 alimentos por 100 g de parte comestível (composição centesimal, minerais, vitaminas e ácidos graxos) | TACO, 4ª ed. revisada e ampliada, NEPA/UNICAMP, 2011 | "É permitida a reprodução total ou parcial do material, desde que seja citada a fonte." |
| `pof-2008-2009-medidas.csv` | Peso em gramas de medidas caseiras (colher, concha, unidade…) de 204 alimentos | IBGE, POF 2008-2009, Tabela de Medidas Referidas | Reúso com citação da fonte |

`Tr` = traço (abaixo do limite de quantificação). Célula vazia = a tabela não publica o valor (não é zero).

As versões processadas vieram do pacote npm [`taco-br-mcp` 0.2.0](https://www.npmjs.com/package/taco-br-mcp) (código MIT), que
converteu a planilha oficial e fez a correspondência entre os alimentos da TACO e os da POF. A correspondência é do autor
daquele projeto, não do IBGE. Texto da licença do pacote:

> MIT License. Copyright (c) 2026 Ian Hudson Vieira. Permission is hereby granted, free of charge, to any person obtaining a
> copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction,
> including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of
> the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions: The
> above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.
> THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
> WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
> COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
> ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
