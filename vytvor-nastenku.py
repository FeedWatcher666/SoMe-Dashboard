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
    {"name": "Schválené úkoly", "color": "PURPLE", "description": "Schváleno uživatelem. Claude Code zpracuje úkol a připraví PR; merge vyžaduje souhlas."},
    {"name": "Schváleno v PR", "color": "BLUE", "description": "Změna má schválený pull request."},
    {"name": "Čeká na souhlas s merge", "color": "YELLOW", "description": "Připraveno ke sloučení; čeká na souhlas uživatele."},
    {"name": "Hotovo", "color": "GREEN", "description": "Změna je dokončená."},
    {"name": "Hlášení", "color": "RED", "description": "Nahlášené chyby a provozní problémy."},
]
LIST = """query($owner:String!,$repo:String!,$after:String,$skip:Boolean!) {
  user(login:$owner) @skip(if:$skip) { id databaseId projectsV2(first:100,after:$after) {
    nodes { id title number url closed } pageInfo { hasNextPage endCursor }
  } }
  repository(owner:$owner,name:$repo) @skip(if:$skip) { id }
}"""
DETAIL = """query($id:ID!,$skip:Boolean!) { node(id:$id) @skip(if:$skip) { ... on ProjectV2 {
  id number url public items(first:1) { totalCount }
  repositories(first:100) { nodes { id } }
  fields(first:100) { nodes { ... on ProjectV2SingleSelectField { id databaseId name options { id name } } } }
  views(first:100) { nodes { id name layout verticalGroupByFields(first:20) {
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
PRIVATE = """mutation($project:ID!,$skip:Boolean!) {
  updateProjectV2(input:{projectId:$project,public:false}) @skip(if:$skip) { clientMutationId }
}"""


def api(query, *, skip=False, **variables):
    # GitHub odmítá nepředanou Boolean! proměnnou i s defaultem v dotazu.
    # Posíláme vždy skutečný JSON boolean, nikoli null ani řetězec.
    if not isinstance(skip, bool):
        raise ValueError("Parametr skip musí být bool.")
    variables["skip"] = skip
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


def rest(path, payload):
    result = subprocess.run(
        ["gh", "api", "--method", "POST", path, "--input", "-"],
        input=json.dumps(payload, ensure_ascii=False), text=True, capture_output=True,
    )
    if result.returncode:
        raise RuntimeError(result.stderr.strip() or "Vytvoření zobrazení nástěnky selhalo.")
    return json.loads(result.stdout)


def has_status_board(project, field_id):
    # Board sloupce používají verticalGroupByFields. groupByFields jsou řádky.
    return any(
        view["layout"] == "BOARD_LAYOUT"
        and any(field.get("id") == field_id
                for field in view["verticalGroupByFields"]["nodes"])
        for view in project["views"]["nodes"]
    )


def configuration_errors(project, field_id, repo_id, names):
    errors = []
    status = next((field for field in project["fields"]["nodes"]
                   if field.get("id") == field_id), None)
    if status is None or [option["name"] for option in status["options"]] != names:
        errors.append(f"nesouhlasí {len(names)} stavů nebo jejich pořadí")
    if not has_status_board(project, field_id):
        errors.append("chybí Board zobrazení se sloupci podle pole Status")
    if not any(repo["id"] == repo_id for repo in project["repositories"]["nodes"]):
        errors.append("chybí propojení s repozitářem")
    if project["public"]:
        errors.append("projekt není soukromý")
    return errors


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
    if args.check:
        # @skip(true) ověří typy a schéma, ale nečte projekty ani nespouští mutace.
        api(LIST, owner=OWNER, repo=REPO, after=None, skip=True)
        api(DETAIL, id="not-used", skip=True)
        api(CREATE, owner="not-used", repo="not-used", title=TITLE, skip=True)
        api(FIELD, field="not-used", options=OPTIONS, skip=True)
        api(LINK, project="not-used", repo="not-used", skip=True)
        api(PRIVATE, project="not-used", skip=True)
        print("API schéma ověřeno bez zápisů. Toto neověřuje právo vytvářet Projects.")
        return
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
    removed_names = set(current_names) - set(names)
    if current["items"]["totalCount"] and removed_names:
        raise RuntimeError("Projekt už má položky. Nebudou odstraněny jejich stavy: "
                           + ", ".join(sorted(removed_names)))
    if current["public"]:
        api(PRIVATE, project=project_id, skip=False)
    if current_names != names:
        old_ids = {o["name"]: o["id"] for o in status["options"]}
        options = [{**o, **({"id": old_ids[o["name"]]} if o["name"] in old_ids else {})} for o in OPTIONS]
        api(FIELD, field=status["id"], options=options, skip=False)
    if not any(r["id"] == repo_id for r in current["repositories"]["nodes"]):
        api(LINK, project=project_id, repo=repo_id, skip=False)
    if not has_status_board(current, status["id"]):
        owner_number, field_number = data["user"]["databaseId"], status["databaseId"]
        if owner_number is None or field_number is None:
            raise RuntimeError("GitHub nevrátil číselné ID vlastníka nebo pole Status pro nastavení sloupců.")
        view_names = {v["name"] for v in current["views"]["nodes"]}
        view_name, suffix = "Nástěnka", 2
        while view_name in view_names:
            view_name = "Nástěnka – stavy" if suffix == 2 else f"Nástěnka – stavy {suffix}"
            suffix += 1
        # GraphQL nenabízí nastavení sloupců při vytvoření view; REST ano.
        # Existující zobrazení zachováme a nové vytvoříme jen při chybějícím nastavení.
        rest(f"users/{owner_number}/projectsV2/{project['number']}/views", {
            "name": view_name, "layout": "board", "vertical_group_by": [field_number],
        })
    verified = api(DETAIL, id=project_id)["node"]
    errors = configuration_errors(verified, status["id"], repo_id, names)
    if errors:
        raise RuntimeError("Závěrečná kontrola: " + "; ".join(errors) + ". " + project["url"])
    print("Hotovo:", project["url"])
    print("Stavy:", " → ".join(names))


if __name__ == "__main__":
    try:
        main()
    except (RuntimeError, OSError, ValueError) as error:
        print("CHYBA:", error, file=sys.stderr)
        sys.exit(1)
