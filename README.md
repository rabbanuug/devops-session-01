# DevOps Practice Project

A hands-on project integrating AWS, Terraform, Docker, Ansible, GitHub Actions, Prometheus, and Grafana into a single cohesive pipeline. All services run on one EC2 instance — keeping the focus on tooling, not cloud spend.

## Architecture

```
Developer pushes code
        ↓
GitHub Repository
        ↓
GitHub Actions CI/CD
  ├── Job 0: check  → terraform fmt/validate + ansible-lint
  ├── Job 1: build  → docker build + Trivy CRITICAL/HIGH scan
  ├── Job 2: push   → push to Docker Hub (tagged with git SHA)
  └── Job 3: deploy → SSH → update .env SHA → docker compose pull + up
        ↓
EC2 instance (Terraform-provisioned, Ubuntu 22.04)
        ↓
Ansible configures server:
  ├── Installs Docker Engine + Compose plugin
  └── Copies configs → docker compose up -d
        ↓
Docker Compose stack:
  ├── app           → :3000  (Node.js, distroless image)
  ├── prometheus    → :9090  (v2.51.0)
  ├── grafana       → :3001  (10.4.0, auto-provisioned)
  └── node-exporter → :9100  (v1.7.0)
        ↓
Prometheus scrapes app:3000/metrics + node-exporter:9100
        ↓
Grafana auto-provisioned dashboard (6 panels, no manual import)
```

## Prerequisites

### Accounts

- AWS account with IAM user (AdministratorAccess or scoped EC2/S3 policy)
- GitHub account with a repository for this project
- Docker Hub account

### Local tools

| Tool      | Min version | Install                                                             |
| --------- | ----------- | ------------------------------------------------------------------- |
| Docker    | 24+         | https://docs.docker.com/get-docker                                  |
| Terraform | 1.7+        | https://developer.hashicorp.com/terraform/install                   |
| Ansible   | 2.15+       | `pip install ansible ansible-lint`                                  |
| AWS CLI   | 2+          | https://docs.aws.amazon.com/cli/latest/userguide/install-cliv2.html |
| Git       | any         | system package                                                      |

### AWS setup

```bash
# Configure CLI credentials
aws configure

# Create S3 bucket for Terraform state (choose a globally unique name)
aws s3api create-bucket \
  --bucket <your-unique-bucket-name> \
  --region ap-southeast-1 \
  --create-bucket-configuration LocationConstraint=ap-southeast-1

# Enable versioning (protects state from accidental deletion)
aws s3api put-bucket-versioning \
  --bucket <your-unique-bucket-name> \
  --versioning-configuration Status=Enabled

# Create EC2 key pair and save the private key
aws ec2 create-key-pair \
  --key-name devops-practice \
  --query 'KeyMaterial' \
  --output text > ~/.ssh/devops-practice.pem

chmod 600 ~/.ssh/devops-practice.pem
```

### Find your AMI ID (Ubuntu 22.04 LTS)

```bash
aws ec2 describe-images \
  --owners 099720109477 \
  --filters 'Name=name,Values=ubuntu/images/hvm-ssd/ubuntu-jammy-22.04-amd64-server-*' \
  --query 'sort_by(Images,&CreationDate)[-1].ImageId' \
  --output text \
  --region ap-southeast-1
```

## Required GitHub Secrets

Add these in **Settings → Secrets and variables → Actions**:

| Secret               | Description                                                     |
| -------------------- | --------------------------------------------------------------- |
| `DOCKERHUB_USERNAME` | Your Docker Hub username                                        |
| `DOCKERHUB_TOKEN`    | Docker Hub access token (Settings → Security → Access Tokens)   |
| `EC2_HOST`           | EC2 public IP (populated after `terraform apply`)               |
| `EC2_SSH_KEY`        | Contents of `~/.ssh/devops-practice.pem` (the full private key) |

## GitHub Actions Workflow

The workflow file lives at `ci-cd/github-actions.yml`. GitHub Actions expects workflows at `.github/workflows/`. Copy it before pushing:

```bash
mkdir -p .github/workflows
cp ci-cd/github-actions.yml .github/workflows/ci-cd.yml
```

## Deployment — Step by Step

### 1. Provision EC2 with Terraform

```bash
cd terraform

# Initialise — pass S3 backend config at init time (no credentials in code)
terraform init \
  -backend-config="bucket=<your-unique-bucket-name>" \
  -backend-config="region=ap-southeast-1"

# Review what will be created
terraform plan \
  -var="key_name=devops-practice" \
  -var="ami_id=<ami-id-from-above>" \
  -var="s3_bucket_name=<your-unique-bucket-name>" \
  -var="allowed_ssh_cidr=$(curl -s https://checkip.amazonaws.com)/32"

# Apply
terraform apply \
  -var="key_name=devops-practice" \
  -var="ami_id=<ami-id-from-above>" \
  -var="s3_bucket_name=<your-unique-bucket-name>" \
  -var="allowed_ssh_cidr=$(curl -s https://checkip.amazonaws.com)/32"

# Copy the output IP
terraform output ec2_public_ip
```

### 2. Build Ansible inventory from Terraform output

```bash
cd ../ansible

EC2_IP=$(terraform -chdir=../terraform output -raw ec2_public_ip)
sed -i "s/EC2_PUBLIC_IP/${EC2_IP}/" inventory.ini

# Verify
cat inventory.ini
```

### 3. Prepare the .env file for Docker Compose

```bash
cd ../docker
cp .env.example .env
```

Edit `.env`:

```
DOCKERHUB_USERNAME=your-dockerhub-username
APP_IMAGE_TAG=latest
GF_ADMIN_PASSWORD=ChangeMe123!
```

### 4. Run Ansible to configure EC2

```bash
cd ../ansible

# Lint first — fail fast before touching the server
ansible-lint playbook.yml

# Wait ~60 s after terraform apply for cloud-init to finish, then:
ansible-playbook -i inventory.ini playbook.yml
```

Ansible will:

- Install Docker Engine + Compose plugin
- Copy all config files to `/opt/devops-practice/`
- Pull images and start the full stack

### 5. Add EC2_HOST secret to GitHub

```bash
# Copy this IP into GitHub Secrets → EC2_HOST
terraform -chdir=terraform output -raw ec2_public_ip
```

### 6. Push code — GitHub Actions runs automatically

```bash
git add .
git commit -m "feat: initial deployment"
git push origin main
```

The pipeline runs: **check → build (Trivy scan) → push → deploy**

### 7. Access services

| Service      | URL                                                     |
| ------------ | ------------------------------------------------------- |
| Application  | `http://<ec2-ip>:3000`                                  |
| Health check | `http://<ec2-ip>:3000/health`                           |
| Metrics      | `http://<ec2-ip>:3000/metrics`                          |
| Prometheus   | `http://<ec2-ip>:9090`                                  |
| Grafana      | `http://<ec2-ip>:3001` (admin / your GF_ADMIN_PASSWORD) |

The Grafana dashboard **"DevOps Practice — App & Host"** loads automatically — no manual import.

## Tearing Down

### Remove the running stack (on EC2)

```bash
ssh -i ~/.ssh/devops-practice.pem ubuntu@<ec2-ip>
cd /opt/devops-practice
docker compose down -v    # -v removes named volumes (Prometheus + Grafana data)
```

### Destroy AWS infrastructure

```bash
cd terraform
terraform destroy \
  -var="key_name=devops-practice" \
  -var="ami_id=<ami-id>" \
  -var="s3_bucket_name=<your-unique-bucket-name>"
```

### Delete the S3 state bucket (optional — costs ~$0)

```bash
# Empty the bucket first (required before deletion)
aws s3 rm s3://<your-unique-bucket-name> --recursive
aws s3api delete-bucket --bucket <your-unique-bucket-name>
```

## Project Structure

```
devops-practice-project/
├── app/
│   ├── src/server.js           # Zero-dependency Node.js HTTP server
│   └── package.json
├── docker/
│   ├── Dockerfile              # Multi-stage distroless build
│   ├── .dockerignore
│   ├── docker-compose.yml      # Pinned images, health checks, named volumes
│   └── .env.example            # Commit this, never .env
├── terraform/
│   ├── versions.tf             # Pinned providers, S3 backend
│   ├── variables.tf
│   ├── main.tf                 # EC2 + security group
│   └── outputs.tf              # ec2_public_ip
├── ansible/
│   ├── inventory.ini           # Populated from terraform output
│   ├── playbook.yml
│   └── roles/base/
│       ├── tasks/main.yml      # Docker install, config copy, compose up
│       └── handlers/main.yml   # community.docker handler (not shell: docker restart)
├── monitoring/
│   ├── prometheus.yml          # Scrape config + alerting rules ref
│   ├── alerts.yml              # AppDown, HighHeapMemory, HighHostMemory
│   └── grafana/provisioning/
│       ├── datasources/prometheus.yml
│       └── dashboards/
│           ├── dashboard.yml
│           └── devops-practice.json  # 6-panel auto-provisioned dashboard
├── ci-cd/
│   └── github-actions.yml      # check → build → push → deploy
└── README.md
```

## Key Design Decisions

**Why distroless for the final image?** No shell, no package manager, no OS utilities — attack surface reduced to the Node.js runtime and your app code only. Trivy will report far fewer CVEs against distroless vs alpine.

**Why `become: true` per-task in Ansible?** Global `become` escalates every task unnecessarily. Scoping it surgically means fewer operations run as root, easier auditing, and lower blast radius if the play is misconfigured.

**Why no DynamoDB for Terraform state locking?** Single-developer project — race conditions on state are not a real risk. Adding DynamoDB without understanding why introduces cost and complexity for no benefit. Add it when the team scales.

**Why `unless-stopped` not `always` on Docker Compose services?** `restart: always` masks crash loops — Docker restarts the container before you can inspect logs. `unless-stopped` only restarts on unclean exits and respects manual `docker stop`.

**Why a Trivy scan before push?** Scanning after push means a vulnerable image is already in the registry. Scanning in the `build` job (local image, never pushed) means a CRITICAL/HIGH finding blocks the pipeline before any artifact leaves the build runner.
