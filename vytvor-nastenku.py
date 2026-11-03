#!/usr/bin/env python3
"""Vytvoří GitHub Projects nástěnku pro SoMe-Dashboard přes lokální gh přihlášení.

Na Macu nejprve povolte gh práva: gh auth refresh -h github.com -s project,repo
Náhled bez sítě: python3 vytvor-nastenku.py --plan
Ověření API bez zápisů: python3 vytvor-nastenku.py --check
Vytvoření: python3 vytvor-nastenku.py
Skript nečte ani nevypisuje hodnoty tokenů. Používá přihlášení GitHub CLI.
"""
import argparse
import json
import shutil
import subprocess
import sys

OWNER = "FeedWatcher666"
REPO = "SoMe-Dashboard"
TITLE = "SoMe-Dashboard – vývoj"
OPTIONS = [
    {"name": "Návrh", "color": "GRAY", "description": "Návrhy změn čekající na posouzení."},
    {"name": "Schváleno v PR", "color": "BLUE", "description": "Změna má schválený pull request."},
    {"name": "Čeká na souhlas s merge", "color": "YELLOW", "description": "Připraveno ke sloučení; čeká na souhlas uživatele."},
    {"name": "Hotovo", "color": "GREEN", "description": "Změna je dokončená."},
    {"name": "Hlášení", "color": "RED", "description": "Nahlášené chyby a provozní problémy."},
]
LIST = """query($owner:String!,$repo:String!,$after:String) {
  user(login:$owner) { id projectsV2(first:100,after:$after) {
    nodes { id title number url closed } pageInfo { hasNextPage endCursor }
  } }
  repository(owner:$owner,name:$repo) { id }
}"""
DETAIL = """query($id:ID!) { node(id:$id) { ... on ProjectV2 {
  id number url public items(first:1) { totalCount }
  repositories(first:100) { nodes { id } }
  fields(first:100) { nodes { ... on ProjectV2SingleSelectField { id name options { id name } } } }
  views(first:100) { nodes { id name layout groupByFields(first:20) {
    nodes { ... on ProjectV2SingleSelectField { id } }
  } } }
} } }"""
CREATE = """mutation($owner:ID!,$repo:ID!,$title:String!,$skip:Boolean!) {
  createProjectV2(input:{ownerId:$owner,repositoryId:$repo,title:$title}) @skip(if:$skip) {
    projectV2 { id number url }
  }
}"""
FIELD = """mutation($field:ID!,$options:[ProjectV2SingleSelectFieldOptionInput!]!,$skip:Boolean!) {
  updateProjectV2Field(input:{fieldId:$field,singleSelectOptions:$options}) @skip(if:$skip) { clientMutationId }
}"""
LINK = """mutation($project:ID!,$repo:ID!,$skip:Boolean!) {
  linkProjectV2ToRepository(input:{projectId:$project,repositoryId:$repo}) @skip(if:$skip) { clientMutationId }
}"""
VIEW = """mutation($project:ID!,$name:String!,$skip:Boolean!) {
  createProjectV2View(input:{projectId:$project,name:$name,layout:BOARD_LAYOUT}) @skip(if:$skip) {
    projectV2View { id name layout }
  }
}"""
PRIVATE = """mutation($project:ID!,$skip:Boolean!) {
  updateProjectV2(input:{projectId:$project,public:false}) @skip(if:$skip) { clientMutationId }
}"""


def api(query, **variables):
    result = subprocess.run(
        ["gh", "api", "graphql", "--input", "-"],
        input=json.dumps({"query": query, "variables": variables}, ensure_ascii=False),
        text=True, capture_output=True,
    )
    if result.returncode:
        raise RuntimeError(result.stderr.strip() or "GitHub API požadavek selhal.")
    payload = json.loads(result.stdout)
    if payload.get("errors"):
        raise RuntimeError("; ".join(e["message"] for e in payload["errors"]))
    return payload["data"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--plan", action="store_true", help="Vypíše plán bez přístupu k síti.")
    mode.add_argument("--check", action="store_true", help="Ověří API schéma; neprovádí zápisy.")
    args = parser.parse_args()
    if args.plan:
        print(json.dumps({"repository": f"{OWNER}/{REPO}", "project": TITLE,
                          "view": "Nástěnka", "columns": OPTIONS}, ensure_ascii=False, indent=2))
        return
    if not shutil.which("gh"):
        raise RuntimeError("Chybí GitHub CLI. Nainstalujte gh a přihlaste se s oprávněními project a repo.")
    projects, cursor = [], None
    while True:
        data = api(LIST, owner=OWNER, repo=REPO, after=cursor)
        if not data.get("user") or not data.get("repository"):
            raise RuntimeError("Vlastník nebo repozitář nejsou dostupné přihlášenému účtu.")
        page = data["user"]["projectsV2"]
        projects.extend(page["nodes"])
        if not page["pageInfo"]["hasNextPage"]:
            break
        cursor = page["pageInfo"]["endCursor"]
    owner_id, repo_id = data["user"]["id"], data["repository"]["id"]
    if args.check:
        # @skip(true) ověří typy a schéma mutací, ale nespouští jejich resolvery.
        api(CREATE, owner=owner_id, repo=repo_id, title=TITLE, skip=True)
        api(FIELD, field="not-used", options=OPTIONS, skip=True)
        api(LINK, project="not-used", repo=repo_id, skip=True)
        api(VIEW, project="not-used", name="Nástěnka", skip=True)
        api(PRIVATE, project="not-used", skip=True)
        print("API schéma ověřeno bez zápisů. Toto neověřuje právo vytvářet Projects.")
        return
    matches = [p for p in projects if p["title"] == TITLE and not p["closed"]]
    if len(matches) > 1:
        raise RuntimeError("Existuje více otevřených nástěnek se stejným názvem. Vyberte správnou ručně.")
    if matches:
        project = matches[0]
        print("Používám existující projekt:", project["url"])
    else:
        project = api(CREATE, owner=owner_id, repo=repo_id, title=TITLE, skip=False)["createProjectV2"]["projectV2"]
        print("Projekt vytvořen:", project["url"], flush=True)
    project_id = project["id"]
    current = api(DETAIL, id=project_id)["node"]
    status = next((f for f in current["fields"]["nodes"] if f.get("name") == "Status"), None)
    if status is None:
        raise RuntimeError("Projekt nemá výchozí pole Status. Skript nepřidává náhradní pole automaticky.")
    names = [o["name"] for o in OPTIONS]
    current_names = [o["name"] for o in status["options"]]
    if current["items"]["totalCount"] and current_names != names:
        raise RuntimeError("Projekt už má položky s jinými stavy. Jejich stavy nebudou přepsány.")
    if current["public"]:
        api(PRIVATE, project=project_id, skip=False)
    if current_names != names:
        old_ids = {o["name"]: o["id"] for o in status["options"]}
        options = [{**o, **({"id": old_ids[o["name"]]} if o["name"] in old_ids else {})} for o in OPTIONS]
        api(FIELD, field=status["id"], options=options, skip=False)
    if not any(r["id"] == repo_id for r in current["repositories"]["nodes"]):
        api(LINK, project=project_id, repo=repo_id, skip=False)
    if not any(v["layout"] == "BOARD_LAYOUT" for v in current["views"]["nodes"]):
        api(VIEW, project=project_id, name="Nástěnka", skip=False)
    verified = api(DETAIL, id=project_id)["node"]
    verified_status = next(f for f in verified["fields"]["nodes"] if f.get("id") == status["id"])
    if ([o["name"] for o in verified_status["options"]] != names
            or not any(v["layout"] == "BOARD_LAYOUT"
                       and any(f.get("id") == status["id"] for f in v["groupByFields"]["nodes"])
                       for v in verified["views"]["nodes"])
            or not any(r["id"] == repo_id for r in verified["repositories"]["nodes"])
            or verified["public"]):
        raise RuntimeError("Závěrečná kontrola nastavení projektu neprošla: " + project["url"])
    print("Hotovo:", project["url"])
    print("Stavy:", " → ".join(names))


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, OSError, ValueError) as error:
        print("CHYBA:", error, file=sys.stderr)
        sys.exit(1)
