"""Direct state-transition tests for the Recall consumer gate."""
import pytest


SDK = "v0.6.0-rc5"
REGISTRY = "0x" + "1" * 40
OWNER = "0x" + "a" * 40
RECIPIENT = "0x" + "b" * 40
ATTACKER = "0x" + "c" * 40
PAYLOAD = "Release tranche R1 after current Recall eligibility check."


def decision(owner=OWNER, *, version=1, status="ACTIVE", enabled=True, validity="REGISTERED_BY_AUTHORIZED_CALLER"):
    return {
        "decision_id": "parent",
        "owner": owner.lower(),
        "version": version,
        "status": status,
        "authorization_enabled": enabled,
        "last_validity": validity,
    }


def gate_fixture(vm, deployer, owner=OWNER, registry_value=None):
    vm.sender = owner
    gate = deployer("contracts/release_gate.py", REGISTRY, sdk_version=SDK)
    values = [registry_value or decision()]

    def call_hook(_vm, request):
        call = request.get("CallContract")
        assert call and str(call["address"]).lower() == REGISTRY.lower()
        assert call["calldata"]["method"] == "get_decision"
        assert call["calldata"]["args"] == ["parent"]
        from genlayer.py import calldata
        return b"\x00" + calldata.encode(values[-1])

    vm._gl_call_hook = call_hook
    return gate, values


def queue(gate, instruction, grant="grant-a", tranche="t1", recipient=RECIPIENT, version=1):
    return gate.queue_release(instruction, grant, tranche, recipient, "parent", version, PAYLOAD)


def assert_failure(call, code):
    with pytest.raises(Exception) as error:
        call()
    assert code in str(error.value)


def test_wrong_signer_cannot_queue(direct_vm, direct_deploy):
    gate, _ = gate_fixture(direct_vm, direct_deploy)
    direct_vm.sender = ATTACKER
    assert_failure(lambda: queue(gate, "wrong-signer"), "only the Recall decision owner")
    assert len(gate.get_release_ids(0, 32)) == 0


def test_duplicate_tranche_is_rejected_across_new_instruction_ids(direct_vm, direct_deploy):
    gate, _ = gate_fixture(direct_vm, direct_deploy)
    queue(gate, "first-id")
    assert_failure(lambda: queue(gate, "second-id"), "already queued")
    assert gate.get_release_ids(0, 32) == ["first-id"]
    assert gate.get_instruction("first-id")["status"] == "QUEUED"


def test_block_denies_claim_without_incrementing_decision_version(direct_vm, direct_deploy):
    gate, values = gate_fixture(direct_vm, direct_deploy)
    queue(gate, "blocked-claim")
    values[-1] = decision(version=1, status="BLOCKED_REASSESSMENT", enabled=False)
    direct_vm.sender = RECIPIENT
    assert_failure(lambda: gate.claim_release("blocked-claim"), "[BLOCKED]")
    assert gate.get_instruction("blocked-claim")["status"] == "QUEUED"
    assert gate.get_entitlement("grant-a", "t1")["consumed"] is False
    assert values[-1]["version"] == 1


def test_stale_version_denies_claim_without_consuming_tranche(direct_vm, direct_deploy):
    gate, values = gate_fixture(direct_vm, direct_deploy)
    queue(gate, "stale-claim")
    values[-1] = decision(version=2, validity="SUPPORTED")
    direct_vm.sender = RECIPIENT
    assert_failure(lambda: gate.claim_release("stale-claim"), "[STALE_VERSION]")
    assert gate.get_instruction("stale-claim")["status"] == "QUEUED"
    assert gate.get_entitlement("grant-a", "t1")["consumed"] is False


def test_registry_failure_denies_queue_without_state_change(direct_vm, direct_deploy):
    gate, _ = gate_fixture(direct_vm, direct_deploy)

    def fail(_vm, _request):
        raise RuntimeError("simulated registry transport failure")

    direct_vm._gl_call_hook = fail
    assert_failure(lambda: queue(gate, "no-registry"), "[REGISTRY_UNAVAILABLE]")
    assert len(gate.get_release_ids(0, 32)) == 0


def test_cancel_and_replace_preserves_history_and_one_tranche(direct_vm, direct_deploy):
    gate, _ = gate_fixture(direct_vm, direct_deploy)
    queue(gate, "cancelled-id")
    gate.cancel_release("cancelled-id")
    queue(gate, "replacement-id")
    assert gate.get_instruction("cancelled-id")["status"] == "CANCELLED"
    assert gate.get_instruction("replacement-id")["status"] == "QUEUED"
    entitlement = gate.get_entitlement("grant-a", "t1")
    assert entitlement["current_instruction_id"] == "replacement-id"
    assert entitlement["consumed"] is False
    assert gate.get_release_ids(0, 32) == ["cancelled-id", "replacement-id"]


def test_stale_instruction_can_be_replaced_at_new_version(direct_vm, direct_deploy):
    gate, values = gate_fixture(direct_vm, direct_deploy)
    queue(gate, "old-version")
    values[-1] = decision(version=2, validity="SUPPORTED")
    queue(gate, "new-version", version=2)
    assert gate.get_instruction("old-version")["status"] == "SUPERSEDED"
    assert gate.get_instruction("new-version")["decision_version"] == 2
