# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }
"""Explicit fixture-only Recall view provider for the permitted fallback proof."""
from genlayer import *
import json
import re


_ADDRESS = re.compile(r"^0x[0-9a-fA-F]{40}$")
PARENT = "fixture-parent-20261129"
CHILD = "fixture-child-20261129"
INDEPENDENT = "fixture-independent-20261129"


class ReleaseGateFixtureRegistry(gl.Contract):
    owner: Address
    decisions: TreeMap[str, str]

    def __init__(self, owner: str):
        if not isinstance(owner, str) or not _ADDRESS.fullmatch(owner) or int(owner[2:], 16) == 0:
            raise gl.vm.UserError("[EXPECTED] invalid fixture owner")
        self.owner = Address(owner)
        for decision_id in (PARENT, CHILD, INDEPENDENT):
            self.decisions[decision_id] = json.dumps({
                "decision_id": decision_id,
                "owner": owner.lower(),
                "version": 1,
                "status": "ACTIVE",
                "authorization_enabled": True,
                "last_validity": "REGISTERED_BY_AUTHORIZED_CALLER",
            }, sort_keys=True, separators=(",", ":"))

    def _only_owner(self) -> None:
        if str(gl.message.sender_address).lower() != str(self.owner).lower():
            raise gl.vm.UserError("[EXPECTED] fixture owner only")

    @gl.public.view
    def get_decision(self, decision_id: str) -> dict:
        if decision_id not in self.decisions:
            raise gl.vm.UserError("[NOT_FOUND] fixture decision not found")
        return json.loads(self.decisions[decision_id])

    @gl.public.write
    def block_for_notice_fixture(self) -> dict:
        self._only_owner()
        output = []
        for decision_id in (PARENT, CHILD):
            decision = json.loads(self.decisions[decision_id])
            decision["status"] = "BLOCKED_REASSESSMENT"
            decision["authorization_enabled"] = False
            self.decisions[decision_id] = json.dumps(decision, sort_keys=True, separators=(",", ":"))
            output.append(decision)
        return {"fixture_only": True, "transition": "notice-like block; no decision version increment", "decisions": output}

    @gl.public.write
    def reassess_parent_fixture(self) -> dict:
        self._only_owner()
        decision = json.loads(self.decisions[PARENT])
        if decision["status"] != "BLOCKED_REASSESSMENT":
            raise gl.vm.UserError("[EXPECTED] fixture parent is not blocked")
        decision["version"] += 1
        decision["status"] = "ACTIVE"
        decision["authorization_enabled"] = True
        decision["last_validity"] = "SUPPORTED"
        self.decisions[PARENT] = json.dumps(decision, sort_keys=True, separators=(",", ":"))
        return {"fixture_only": True, "decision": decision, "child_remains_blocked": json.loads(self.decisions[CHILD])["status"] == "BLOCKED_REASSESSMENT"}
