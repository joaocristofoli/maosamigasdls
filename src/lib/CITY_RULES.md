# Regras Oficiais de Cidade

## Representacao oficial
- Toda cidade no sistema deve ser exibida como `Cidade - UF`.
- Campos string de cidade devem persistir exatamente a label canonica `Cidade - UF`.
- Modelos que ja usam `city` + `state` separados devem continuar estruturados, mas toda entrada e saida deve passar pelo helper central de cidade.

## O que e proibido
- Nao criar input livre de cidade em telas estruturadas.
- Nao comparar cidade por string direta sem o normalizador central.
- Nao persistir cidade em formatos como `Toledo/PR`, `toledo`, `Curitiba PR` ou variacoes livres.

## O que toda nova feature deve fazer
- Reutilizar `src/lib/city-utils.ts`.
- Reutilizar `CityAutocomplete` para selecao unica.
- Reutilizar `CityMultiSelect` para listas de cidades.
- Exibir cidade sempre no formato `Cidade - UF`.
- Validar no backend com o dataset oficial local de cidades.

## CEP
- CEP deve ser consultado pela rota interna do projeto.
- A resposta do CEP deve ser normalizada para a label canonica `Cidade - UF`.
- O preenchimento automatico nao substitui a validacao backend.

## Cobertura e comparacoes
- Toda comparacao de cobertura do avaliador deve usar a label canonica ou o comparador central.
- `assignedCities` deve conter apenas labels canonicas validas.

## Dataset oficial
- A fonte oficial do projeto para cidades brasileiras e `src/data/br-cities.json`.
- Qualquer sincronizacao ou backfill deve usar esse dataset como verdade canonica.
