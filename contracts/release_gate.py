# { "Depends": "py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6" }
"""Non-monetary grant tranche instructions guarded by Recall decision state."""
from genlayer import *
import json
import re


@gl.contract_interface
class RecallRegistry:
    class View:
        def get_decision(self, decision_id: str) -> dict: ...

    class Write:
        pass


MAX_INSTRUCTIONS = 256
MAX_PAYLOAD = 1000
MAX_PAGE = 32
_ID = re.compile(r"^[a-zA-Z0-9][a-zA-Z0-9_-]{0,47}$")
_ADDRESS = re.compile(r"^0x[0-9a-fA-F]{40}$")


def _valid_id(value: str, field: str) -> str:
    if not isinstance(value, str) or not _ID.fullmatch(value):
        raise gl.vm.UserError(f"[EXPECTED] invalid {field}")
    return value


def _valid_address(value: str, field: str) -> str:
    if not isinstance(value, str) or not _ADDRESS.fullmatch(value) or int(value[2:], 16) == 0:
        raise gl.vm.UserError(f"[EXPECTED] invalid {field} address")
    return value.lower()


def _decode(raw: str) -> dict:
    try:
        value = json.loads(raw)
    except Exception:
        raise gl.vm.UserError("[STATE] release record is malformed")
    if not isinstance(value, dict):
        raise gl.vm.UserError("[STATE] release record is malformed")
    return value


class ReleaseGate(gl.Contract):
    registry_address: Address
    instructions: TreeMap[str, str]
    entitlements: TreeMap[str, str]
    instruction_order: DynArray[str]

    def __init__(self, registry_address: str):
        if not isinstance(registry_address, str) or not _ADDRESS.fullmatch(registry_address) or int(registry_address[2:], 16) == 0:
            raise gl.vm.UserError("[EXPECTED] invalid Recall registry address")
        self.registry_address = Address(registry_address)

    def _sender(self) -> str:
        return str(gl.message.sender_address).strip().lower()

    def _decision(self, decision_id: str) -> dict:
        try:
            decision = RecallRegistry(self.registry_address).view().get_decision(decision_id)
        except Exception:
            raise gl.vm.UserError("[REGISTRY_UNAVAILABLE] Recall decision read failed; release denied")
        if not isinstance(decision, dict):
            raise gl.vm.UserError("[REGISTRY_MALFORMED] Recall returned no decision record")
        owner = decision.get("owner")
        version = decision.get("version")
        status = decision.get("status")
        enabled = decision.get("authorization_enabled")
        validity = decision.get("last_validity")
        if (
            decision.get("decision_id") != decision_id
            or not isinstance(owner, str)
            or not _ADDRESS.fullmatch(owner)
            or type(version) is not int
            or version < 1
            or not isinstance(status, str)
            or type(enabled) is not bool
            or not isinstance(validity, str)
        ):
            raise gl.vm.UserError("[REGISTRY_MALFORMED] Recall decision fields are invalid")
        return decision

    def _require_active(self, decision: dict, expected_version: int) -> None:
        if decision["version"] != expected_version:
            raise gl.vm.UserError("[STALE_VERSION] Recall decision version changed")
        if decision["status"] != "ACTIVE" or decision["authorization_enabled"] is not True:
            raise gl.vm.UserError("[BLOCKED] Recall authorization is disabled")
        if decision["last_validity"] not in ("REGISTERED_BY_AUTHORIZED_CALLER", "SUPPORTED"):
            raise gl.vm.UserError("[UNSUPPORTED_STATE] Recall decision has no recognized active basis")

    def _entitlement_key(self, grant_id: str, tranche_id: str) -> str:
        return grant_id + "::" + tranche_id

    @gl.public.write
    def queue_release(
        self,
        instruction_id: str,
        grant_id: str,
        tranche_id: str,
        recipient: str,
        decision_id: str,
        expected_version: u256,
        payload: str,
    ) -> dict:
        instruction_id = _valid_id(instruction_id, "instruction ID")
        grant_id = _valid_id(grant_id, "grant ID")
        tranche_id = _valid_id(tranche_id, "tranche ID")
        decision_id = _valid_id(decision_id, "decision ID")
        recipient = _valid_address(recipient, "recipient")
        if type(expected_version) is bool or not isinstance(expected_version, int) or int(expected_version) < 1:
            raise gl.vm.UserError("[EXPECTED] decision version must be positive")
        if not isinstance(payload, str) or not payload.strip() or len(payload.strip()) > MAX_PAYLOAD:
            raise gl.vm.UserError("[EXPECTED] release instruction must contain 1-1000 characters")
        payload = payload.strip()
        if instruction_id in self.instructions:
            raise gl.vm.UserError("[EXPECTED] instruction ID is already used")
        if len(self.instruction_order) >= MAX_INSTRUCTIONS:
            raise gl.vm.UserError("[LIMIT] release instruction history is full")

        sender = self._sender()
        decision = self._decision(decision_id)
        self._require_active(decision, int(expected_version))
        if decision["owner"].lower() != sender:
            raise gl.vm.UserError("[EXPECTED] only the Recall decision owner can queue a release")

        key = self._entitlement_key(grant_id, tranche_id)
        previous_raw = self.entitlements.get(key, "")
        if previous_raw:
            entitlement = _decode(previous_raw)
            if entitlement.get("owner") != sender or entitlement.get("decision_id") != decision_id:
                raise gl.vm.UserError("[EXPECTED] grant tranche is already bound to another owner or decision")
            if entitlement.get("consumed") is True:
                raise gl.vm.UserError("[EXPECTED] grant tranche was already claimed")
            previous_id = entitlement.get("current_instruction_id", "")
            if previous_id:
                previous = _decode(self.instructions.get(previous_id, "{}"))
                if previous.get("status") == "QUEUED":
                    if previous.get("decision_version") == int(expected_version):
                        raise gl.vm.UserError("[EXPECTED] an instruction for this grant tranche is already queued")
                    previous["status"] = "SUPERSEDED"
                    self.instructions[previous_id] = json.dumps(previous, sort_keys=True, separators=(",", ":"))
        else:
            entitlement = {
                "grant_id": grant_id,
                "tranche_id": tranche_id,
                "owner": sender,
                "decision_id": decision_id,
                "consumed": False,
                "current_instruction_id": "",
            }

        instruction = {
            "instruction_id": instruction_id,
            "grant_id": grant_id,
            "tranche_id": tranche_id,
            "tranche_key": key,
            "owner": sender,
            "recipient": recipient,
            "decision_id": decision_id,
            "decision_version": int(expected_version),
            "payload": payload,
            "status": "QUEUED",
            "validity_at_queue": decision["last_validity"],
        }
        entitlement["current_instruction_id"] = instruction_id
        self.instructions[instruction_id] = json.dumps(instruction, sort_keys=True, separators=(",", ":"))
        self.entitlements[key] = json.dumps(entitlement, sort_keys=True, separators=(",", ":"))
        self.instruction_order.append(instruction_id)
        return instruction

    @gl.public.write
    def claim_release(self, instruction_id: str) -> dict:
        instruction_id = _valid_id(instruction_id, "instruction ID")
        if instruction_id not in self.instructions:
            raise gl.vm.UserError("[NOT_FOUND] release instruction not found")
        instruction = _decode(self.instructions[instruction_id])
        if instruction.get("status") != "QUEUED":
            raise gl.vm.UserError("[EXPECTED] release instruction is not claimable")
        if self._sender() != instruction.get("recipient"):
            raise gl.vm.UserError("[EXPECTED] only the bound recipient can claim")
        entitlement = _decode(self.entitlements.get(instruction["tranche_key"], "{}"))
        if entitlement.get("current_instruction_id") != instruction_id:
            raise gl.vm.UserError("[EXPECTED] release instruction was replaced")
        if entitlement.get("consumed") is True:
            raise gl.vm.UserError("[EXPECTED] grant tranche was already claimed")

        decision = self._decision(instruction["decision_id"])
        self._require_active(decision, instruction["decision_version"])
        if decision["owner"].lower() != instruction["owner"]:
            raise gl.vm.UserError("[REGISTRY_MALFORMED] Recall decision owner changed")

        instruction["status"] = "CLAIMED"
        instruction["claimed_by"] = self._sender()
        entitlement["consumed"] = True
        self.instructions[instruction_id] = json.dumps(instruction, sort_keys=True, separators=(",", ":"))
        self.entitlements[instruction["tranche_key"]] = json.dumps(entitlement, sort_keys=True, separators=(",", ":"))
        return instruction

    @gl.public.write
    def cancel_release(self, instruction_id: str) -> dict:
        instruction_id = _valid_id(instruction_id, "instruction ID")
        if instruction_id not in self.instructions:
            raise gl.vm.UserError("[NOT_FOUND] release instruction not found")
        instruction = _decode(self.instructions[instruction_id])
        if self._sender() != instruction.get("owner"):
            raise gl.vm.UserError("[EXPECTED] only the bound owner can cancel")
        if instruction.get("status") != "QUEUED":
            raise gl.vm.UserError("[EXPECTED] only a queued instruction can be cancelled")
        instruction["status"] = "CANCELLED"
        self.instructions[instruction_id] = json.dumps(instruction, sort_keys=True, separators=(",", ":"))
        return instruction

    @gl.public.view
    def get_instruction(self, instruction_id: str) -> dict:
        instruction_id = _valid_id(instruction_id, "instruction ID")
        if instruction_id not in self.instructions:
            raise gl.vm.UserError("[NOT_FOUND] release instruction not found")
        return _decode(self.instructions[instruction_id])

    @gl.public.view
    def get_entitlement(self, grant_id: str, tranche_id: str) -> dict:
        grant_id = _valid_id(grant_id, "grant ID")
        tranche_id = _valid_id(tranche_id, "tranche ID")
        raw = self.entitlements.get(self._entitlement_key(grant_id, tranche_id), "")
        if not raw:
            raise gl.vm.UserError("[NOT_FOUND] grant tranche not registered")
        return _decode(raw)

    @gl.public.view
    def get_release_ids(self, offset: u256, limit: u256) -> list:
        if int(limit) < 1 or int(limit) > MAX_PAGE:
            raise gl.vm.UserError("[EXPECTED] page size must be between 1 and 32")
        start = int(offset)
        stop = min(start + int(limit), len(self.instruction_order))
        return [self.instruction_order[index] for index in range(start, stop)]

    @gl.public.view
    def get_registry_address(self) -> str:
        return str(self.registry_address)

    @gl.public.view
    def preview_release(self, instruction_id: str) -> dict:
        instruction = self.get_instruction(instruction_id)
        try:
            decision = self._decision(instruction["decision_id"])
        except Exception:
            return {"instruction_id": instruction_id, "available": False, "eligible": False, "reason": "Recall registry read unavailable; release is denied."}
        if instruction["status"] != "QUEUED":
            return {"instruction_id": instruction_id, "available": True, "eligible": False, "reason": "Instruction is " + instruction["status"].lower() + ".", "decision": decision}
        if decision["owner"].lower() != instruction["owner"]:
            return {"instruction_id": instruction_id, "available": False, "eligible": False, "reason": "Recall decision owner changed; release is denied."}
        entitlement = _decode(self.entitlements.get(instruction["tranche_key"], "{}"))
        if entitlement.get("current_instruction_id") != instruction_id or entitlement.get("consumed") is True:
            return {"instruction_id": instruction_id, "available": True, "eligible": False, "reason": "This tranche is replaced or already claimed.", "decision": decision}
        if decision.get("version") != instruction["decision_version"]:
            return {"instruction_id": instruction_id, "available": True, "eligible": False, "reason": "Stale decision version; owner must replace this instruction.", "decision": decision}
        if decision["status"] != "ACTIVE" or decision["authorization_enabled"] is not True:
            return {"instruction_id": instruction_id, "available": True, "eligible": False, "reason": "Recall has blocked this authorization.", "decision": decision}
        if decision["last_validity"] not in ("REGISTERED_BY_AUTHORIZED_CALLER", "SUPPORTED"):
            return {"instruction_id": instruction_id, "available": True, "eligible": False, "reason": "Recall has no recognized active basis.", "decision": decision}
        return {"instruction_id": instruction_id, "available": True, "eligible": True, "reason": "Recipient may claim; the contract will read Recall again during execution.", "decision": decision}
