"""Antes do commit ou de publicar: nada de pessoal no que vai para o git.
Procura a chave e o endereço do config.json e, se existir, cada expressão de pessoal/termos.txt,
nos nomes e no conteúdo dos arquivos versionados e nas mensagens dos commits ainda não enviados.
Uso: python -I -X utf8 scripts/varredura.py [pasta]   (sai com erro se achar; nunca mostra a chave)"""
import fnmatch, json, pathlib, re, subprocess, sys

raiz = pathlib.Path(__file__).resolve().parent.parent
alvo = pathlib.Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else raiz
SO_AQUI = (raiz / "pessoal" / "so-aqui.txt")  # arquivos que não são publicados: só a chave é conferida neles

def ler(p):
    return p.read_text(encoding="utf-8-sig") if p.is_file() else ""

def git(*args):
    r = subprocess.run(["git", *args], cwd=alvo, capture_output=True)
    return r.stdout.decode("utf8", "replace") if r.returncode == 0 else ""

linhas = lambda t: [x.strip() for x in t.splitlines() if x.strip() and not x.startswith("#")]
agenda = json.loads(ler(raiz / "config.json") or "{}").get("agenda", {})
segredos = {k: agenda[k] for k in ("url", "chave") if agenda.get(k)}
termos = [re.compile(t, re.I) for t in linhas(ler(raiz / "pessoal" / "termos.txt"))]
so_aqui = linhas(ler(SO_AQUI))
nomes = [n for n in git("ls-files", "-z").split("\0") if n and (alvo / n).is_file()]
if not nomes:
    sys.exit(f"Nenhum arquivo versionado em {alvo}")

achados = []
for n in nomes:
    dados = (alvo / n).read_bytes()
    achados += [f"{k} do config.json em {n}" for k, v in segredos.items() if v.encode() in dados]
    if any(fnmatch.fnmatch(n, p) for p in so_aqui):
        continue
    achados += [f"nome do arquivo: {n}" for t in termos if t.search(n)]
    if b"\0" in dados[:8000]:
        continue  # imagem: só olhando
    for i, linha in enumerate(dados.decode("utf8", "replace").splitlines(), 1):
        achados += [f"{n}:{i}: {m.group(0)}" for t in termos for m in [t.search(linha)] if m]
# Sem ramo remoto, todos os commits.
faixa = "@{u}..HEAD" if git("rev-parse", "--verify", "-q", "@{u}") else "HEAD"
mensagens = git("log", "--format=%h %B", faixa)
achados += [f"mensagem de commit: {m.group(0)}" for t in termos for m in t.finditer(mensagens)]
if alvo != raiz:
    autores = set(git("log", "--format=%ae%n%ce", "HEAD").split())
    achados += [f"e-mail de commit que não é noreply: {a}" for a in autores if not a.endswith("noreply.github.com")]

print("\n".join(f"ACHADO {a}" for a in achados))
print(f"{len(nomes)} arquivos, {len(segredos)} valores e {len(termos)} termos; {len(achados)} achados")
sys.exit(bool(achados))
