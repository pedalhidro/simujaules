#!/usr/bin/env bash
# vm-identity.sh — a conta de serviço da VM de cálculo. Pra ser source-ado pelo
# bake-instance.sh e pelo deploy-orchestrator.sh (espera GCP_PROJECT e run()).
#
# A VM lê os dois tokens do Secret Manager com a identidade DELA. Antes eles iam
# na metadata da instância, que qualquer pessoa com leitura no projeto vê no
# console e que qualquer processo da VM lê sem senha.
#
# A conta só pode ler esses dois segredos — nada mais no projeto. Por isso a VM
# NUNCA deve rodar com a conta padrão do Compute, que costuma ser Editor.

VM_SERVICE_ACCOUNT="${VM_SERVICE_ACCOUNT:-simu-compute-vm@${GCP_PROJECT}.iam.gserviceaccount.com}"
AUTH_TOKEN_SECRET="${AUTH_TOKEN_SECRET:-simu-cloud-token}"
CF_TOKEN_SECRET="${CF_TOKEN_SECRET:-simu-cf-dns-token}"

# Idempotente.
ensure_vm_identity() {
  local secret
  if ! gcloud iam service-accounts describe "$VM_SERVICE_ACCOUNT" \
      --project="$GCP_PROJECT" >/dev/null 2>&1; then
    run gcloud iam service-accounts create "${VM_SERVICE_ACCOUNT%%@*}" \
      --project="$GCP_PROJECT" --display-name="Simujaules: VM de cálculo"
    run sleep 15                    # uma conta nova demora a valer pro IAM
  fi
  for secret in "$AUTH_TOKEN_SECRET" "$CF_TOKEN_SECRET"; do
    run gcloud secrets add-iam-policy-binding "$secret" --project="$GCP_PROJECT" \
      --member="serviceAccount:${VM_SERVICE_ACCOUNT}" \
      --role=roles/secretmanager.secretAccessor --format=none
  done
}
