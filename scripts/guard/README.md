# Trava contra vazamento de dado de empresa

`make guard` varre os arquivos rastreados pelo git (`git ls-files`) contra uma lista de termos proibidos que fica **fora**
do repositório. Binários só têm o nome conferido. A comparação ignora maiúsculas e acentos. A saída é `arquivo:linha` com o
termo mascarado (duas letras + `***`); nunca imprime o termo inteiro.

- Lista: `FORBIDDEN_TERMS` (um termo por linha) ou `FORBIDDEN_TERMS_FILE` (padrão `~/.config/reservada/forbidden-terms.txt`).
- Sem lista: aviso e saída 0 localmente; com `CI=true`, saída 1. Em CI, definir o segredo `FORBIDDEN_TERMS`.
- Linha `re:<regex>` na lista é expressão regular (case-insensitive, aplicada ao texto já sem acento e ao caminho); a saída mascara como `re***`.
  Use fronteira de palavra (`\b`) para não pegar palavras maiores.
- Regras fixas versionadas no script (valem mesmo sem lista): par `latitude,longitude` com 3+ casas decimais fora da allowlist de
  valores fictícios (`-10.0000,-50.0000`) e URL de lugar do Google Maps (caminho `/maps/` + `place/` + nome) com nome diferente de `Exemplo`. A saída nunca imprime o valor.
- Nomes comerciais versionados no próprio script: `orcamento*`, `proposta*`, `contrato*` (qualquer pasta) e `docs/**/*.pdf`.
- `make guard-test` roda o teste unitário (lista fictícia em diretório temporário); `make check` roda os dois.

## Hook de pre-commit (opcional, por clone)

Não é instalado automaticamente. Para ligar neste clone:

```bash
printf '#!/bin/sh\nexec make guard\n' > .git/hooks/pre-commit && chmod +x .git/hooks/pre-commit
```

Ele confere a árvore de trabalho. A checagem do que vai no commit continua sendo
`git diff --cached | grep '^+' | grep -iFf <lista>` (deve sair vazia).
