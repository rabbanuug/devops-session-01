# 🚀 Complete Setup Guide: DevOps Practice Project

A step-by-step guide to deploy and run this full-stack DevOps project with automated CI/CD.

## 📋 Table of Contents

- [Prerequisites](#prerequisites)
- [Project Overview](#project-overview)
- [AWS Setup](#aws-setup)
- [GitHub Setup](#github-setup)
- [Docker Hub Setup](#docker-hub-setup)
- [Local Environment Setup](#local-environment-setup)
- [Infrastructure Deployment](#infrastructure-deployment)
- [CI/CD Configuration](#cicd-configuration)
- [Testing & Verification](#testing--verification)
- [Troubleshooting Guide](#troubleshooting-guide)
- [Common Issues & Solutions](#common-issues--solutions)

---

## 📦 Prerequisites

Before starting, ensure you have:

### **Accounts Required**
1. **AWS Account** - Free tier eligible
2. **GitHub Account** - Free
3. **Docker Hub Account** - Free

### **Local Tools to Install**
```bash
# AWS CLI
curl "https://awscli.amazonaws.com/awscli-exe-linux-x86_64.zip" -o "awscliv2.zip"
unzip awscliv2.zip
sudo ./aws/install

# Terraform (v1.7+)
wget -O- https://apt.releases.hashicorp.com/gpg | sudo gpg --dearmor -o /usr/share/keyrings/hashicorp-archive-keyring.gpg
echo "deb [signed-by=/usr/share/keyrings/hashicorp-archive-keyring.gpg] https://apt.releases.hashicorp.com $(lsb_release -cs) main" | sudo tee /etc/apt/sources.list.d/hashicorp.list
sudo apt update && sudo apt install terraform

# Ansible
pip install ansible ansible-lint

# Git
sudo apt install git

# GitHub CLI
curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg | sudo dd of=/usr/share/keyrings/githubcli-archive-keyring.gpg
echo "deb [arch=$(dpkg --print-architecture) signed-by=/usr/share/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" | sudo tee /etc/apt/sources.list.d/github-cli.list
sudo apt update && sudo apt install gh

# Docker (for local testing)
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
```

---

## 🏗️ Project Overview

### **Architecture**
```
Developer pushes code → GitHub
    ↓
GitHub Actions CI/CD Pipeline
    ↓
    ├─ Job 1: Check (Terraform + Ansible lint)
    ├─ Job 2: Build (Docker + Trivy scan)
    ├─ Job 3: Push (Docker Hub)
    └─ Job 4: Deploy (EC2 with health checks)
    ↓
AWS EC2 Instance (Ubuntu 22.04)
    ↓
Docker Compose Stack
    ├─ App (Node.js, port 3000)
    ├─ Prometheus (port 9090)
    ├─ Grafana (port 3001)
    └─ Node Exporter (port 9100)
```

### **Technologies Used**
- **Infrastructure**: AWS EC2, Terraform, Ansible
- **Containerization**: Docker, Docker Hub
- **CI/CD**: GitHub Actions
- **Monitoring**: Prometheus, Grafana, Node Exporter
- **Application**: Node.js (zero dependencies)

---

## ☁️ AWS Setup

### **Step 1: Configure AWS CLI**

```bash
# Configure AWS credentials
aws configure

# You'll be prompted for:
# AWS Access Key ID: [Your IAM user access key]
# AWS Secret Access Key: [Your IAM user secret key]
# Default region: ap-southeast-1
# Default output format: json
```

### **Step 2: Create S3 Bucket for Terraform State**

```bash
# Choose a UNIQUE bucket name (globally unique across all AWS)
BUCKET_NAME="devops-practice-tfstate-$(aws sts get-caller-identity --query Account --output text)"

# Create bucket
aws s3api create-bucket \
  --bucket "$BUCKET_NAME" \
  --region ap-southeast-1 \
  --create-bucket-configuration LocationConstraint=ap-southeast-1

# Enable versioning (important for state protection)
aws s3api put-bucket-versioning \
  --bucket "$BUCKET_NAME" \
  --versioning-configuration Status=Enabled

echo "S3 Bucket created: $BUCKET_NAME"
```

### **Step 3: Create EC2 Key Pair**

```bash
# Create SSH directory if it doesn't exist
mkdir -p ~/.ssh
chmod 700 ~/.ssh

# Create key pair
aws ec2 create-key-pair \
  --key-name devops-practice \
  --query 'KeyMaterial' \
  --output text > ~/.ssh/devops-practice.pem

# Set correct permissions
chmod 600 ~/.ssh/devops-practice.pem

echo "Key pair created and saved to ~/.ssh/devops-practice.pem"
```

### **Step 4: Find Ubuntu 22.04 AMI ID**

```bash
# Get latest Ubuntu 22.04 AMI in ap-southeast-1
AMI_ID=$(aws ec2 describe-images \
  --owners 099720109477 \
  --region ap-southeast-1 \
  --filters 'Name=name,Values=ubuntu/images/hvm-ssd/ubuntu-jammy-22.04-amd64-server-*' \
  --query 'sort_by(Images,&CreationDate)[-1].ImageId' \
  --output text)

echo "Ubuntu 22.04 AMI ID: $AMI_ID"
```

---

## 🐙 GitHub Setup

### **Step 1: Fork or Clone Repository**

```bash
# Option A: Fork the repository first on GitHub, then:
git clone https://github.com/YOUR_USERNAME/devops-session.git
cd devops-session

# Option B: If you have direct access:
git clone https://github.com/rabbanuug/devops-session.git
cd devops-session
```

### **Step 2: Initialize Git (if not already done)**

```bash
git init
git config user.email "your-email@example.com"
git config user.name "Your Name"

# Add remote
git remote add origin https://github.com/YOUR_USERNAME/devops-session.git
```

### **Step 3: Authenticate GitHub CLI**

```bash
# Login to GitHub
gh auth login

# Follow the prompts:
# - Choose GitHub.com
# - Choose SSH or HTTPS (HTTPS recommended)
# - Login with browser credentials
# - Install gh git credentials helper: Yes
```

---

## 🐳 Docker Hub Setup

### **Step 1: Create Docker Hub Access Token**

1. Go to: https://hub.docker.com/settings/security
2. Click **"New Access Token"**
3. Name: `CI/CD Pipeline`
4. Permissions: **Read & Write** ⚠️ (IMPORTANT: Must be Read & Write, not Read Only)
5. Click **"Generate"**
6. **COPY THE TOKEN** - You won't see it again!

### **Step 2: Create Docker Hub Repository**

1. Go to: https://hub.docker.com/repository/create
2. Name: `devops-app`
3. Visibility: **Public** (for free tier)
4. Click **"Create"**

### **Step 3: Add Secrets to GitHub**

Run these commands in your terminal:

```bash
# Docker Hub Username (your actual Docker Hub username)
echo "YOUR_DOCKER_USERNAME" | gh secret set DOCKERHUB_USERNAME --body=-

# Docker Hub Token (the token you created in Step 1)
echo "YOUR_DOCKER_TOKEN_HERE" | gh secret set DOCKERHUB_TOKEN --body=-

# EC2 Public IP (we'll get this after Terraform apply)
# This will be set later after infrastructure deployment
```

⚠️ **IMPORTANT**: Replace `YOUR_DOCKER_USERNAME` and `YOUR_DOCKER_TOKEN_HERE` with your actual values!

---

## 💻 Local Environment Setup

### **Step 1: Clone and Navigate**

```bash
cd devops-session
```

### **Step 2: Verify All Files**

Ensure these files exist:
```
devops-session/
├── app/
│   ├── src/server.js          # Node.js application
│   └── package.json           # Package manifest
├── docker/
│   ├── Dockerfile             # Multi-stage build
│   ├── docker-compose.yml     # Service orchestration
│   └── .env.example           # Environment template
├── terraform/
│   ├── main.tf               # EC2 configuration
│   ├── variables.tf          # Input variables
│   ├── outputs.tf            # Output values
│   └── versions.tf           # Provider versions
├── ansible/
│   ├── inventory.ini         # EC2 inventory
│   ├── playbook.yml          # Main playbook
│   └── roles/base/
│       ├── tasks/main.yml    # Server setup tasks
│       └── handlers/main.yml # Service handlers
├── monitoring/
│   ├── prometheus.yml        # Prometheus config
│   ├── alerts.yml            # Alert rules
│   └── grafana/
│       └── provisioning/     # Grafana auto-config
├── .github/workflows/
│   ├── ci-cd.yml             # CI/CD pipeline
│   └── rollback.yml          # Rollback workflow
└── README.md                 # Project documentation
```

---

## 🏗️ Infrastructure Deployment

### **Step 1: Initialize Terraform**

```bash
cd terraform

# Get S3 bucket name from earlier
BUCKET_NAME="devops-practice-tfstate-$(aws sts get-caller-identity --query Account --output text)"

# Initialize with S3 backend
terraform init \
  -backend-config="bucket=$BUCKET_NAME" \
  -backend-config="region=ap-southeast-1" \
  -backend-config="key=devops-practice/terraform.tfstate"

# Verify initialization
terraform validate
```

### **Step 2: Get Your Public IP for SSH Access**

```bash
# Get your current public IP
YOUR_IP=$(curl -s https://checkip.amazonaws.com)
echo "Your IP: $YOUR_IP"
```

### **Step 3: Plan and Apply Infrastructure**

```bash
# Get AMI ID
AMI_ID=$(aws ec2 describe-images \
  --owners 099720109477 \
  --region ap-southeast-1 \
  --filters 'Name=name,Values=ubuntu/images/hvm-ssd/ubuntu-jammy-22.04-amd64-server-*' \
  --query 'sort_by(Images,&CreationDate)[-1].ImageId' \
  --output text)

# Plan
terraform plan \
  -var="key_name=devops-practice" \
  -var="ami_id=$AMI_ID" \
  -var="s3_bucket_name=$BUCKET_NAME" \
  -var="allowed_ssh_cidr=${YOUR_IP}/32" \
  -out=tfplan

# Apply
terraform apply tfplan

# Get EC2 public IP
EC2_IP=$(terraform output -raw ec2_public_ip)
echo "EC2 Public IP: $EC2_IP"
```

### **Step 4: Update Ansible Inventory**

```bash
cd ../ansible

# Update inventory with actual EC2 IP
sed -i "s/EC2_PUBLIC_IP/${EC2_IP}/" inventory.ini

# Verify
cat inventory.ini
```

Expected output:
```
[app_server]
54.251.69.120 ansible_user=ubuntu ansible_ssh_private_key_file=~/.ssh/devops-practice.pem

[app_server:vars]
ansible_ssh_common_args='-o StrictHostKeyChecking=no -o ConnectTimeout=30'
ansible_python_interpreter=/usr/bin/python3
```

### **Step 5: Prepare Docker .env File**

```bash
cd ../docker

# Copy example
cp .env.example .env

# Edit with your values
nano .env
```

Update the file:
```
DOCKERHUB_USERNAME=your_docker_username
APP_IMAGE_TAG=latest
GF_ADMIN_PASSWORD=YourSecurePassword123!
```

### **Step 6: Run Ansible to Configure Server**

```bash
cd ../ansible

# Wait 2 minutes for cloud-init to finish
echo "Waiting 120 seconds for cloud-init..."
sleep 120

# Test SSH connection
ssh -o StrictHostKeyChecking=no -i ~/.ssh/devops-practice.pem ubuntu@$EC2_IP "whoami && uptime"

# Run Ansible playbook
ansible-playbook -i inventory.ini playbook.yml -v
```

⏱️ **This will take 5-10 minutes** - Ansible will:
- Install Docker Engine
- Configure Docker Compose
- Copy configuration files
- Start monitoring stack (Prometheus, Grafana, Node Exporter)

---

## ⚙️ CI/CD Configuration

### **Step 1: Verify GitHub Secrets**

```bash
# List all configured secrets
gh secret list

# You should see:
# DOCKERHUB_USERNAME    (your Docker Hub username)
# DOCKERHUB_TOKEN       (your Docker Hub access token)
# EC2_HOST              (will be set next)
# EC2_SSH_KEY           (will be set next)
```

### **Step 2: Add EC2 Credentials as GitHub Secrets**

```bash
# Get EC2 public IP from Terraform
EC2_IP=$(terraform -chdir=terraform output -raw ec2_public_ip)

# Set EC2_HOST
echo "$EC2_IP" | gh secret set EC2_HOST --body=-

# Set EC2_SSH_KEY
cat ~/.ssh/devops-practice.pem | gh secret set EC2_SSH_KEY --body=-

# Verify all secrets
gh secret list
```

Expected output:
```
DOCKERHUB_TOKEN    Updated recently
DOCKERHUB_USERNAME Updated recently
EC2_HOST           Updated recently
EC2_SSH_KEY        Updated recently
```

### **Step 3: Verify Workflow Files**

Ensure workflow files are in place:
```bash
ls -la .github/workflows/
```

Should see:
- `ci-cd.yml` - Main CI/CD pipeline
- `rollback.yml` - Manual rollback workflow

### **Step 4: Commit and Push to Trigger Pipeline**

```bash
# Add all files
git add .

# Initial commit
git commit -m "feat: initial full-stack DevOps project with CI/CD pipeline"

# Push to trigger GitHub Actions
git push -u origin main
```

🚀 **This will trigger the CI/CD pipeline automatically!**

---

## 🧪 Testing & Verification

### **Verify Pipeline Success**

```bash
# Watch workflow runs
gh run list

# Watch specific run
gh run watch   # Follows the latest run in real-time

# View failed logs (if any)
gh run view --log-failed
```

### **Verify Deployment**

```bash
# Get EC2 IP
EC2_IP=$(terraform -chdir=terraform output -raw ec2_public_ip)

# Test application
curl http://$EC2_IP:3000/
curl http://$EC2_IP:3000/health
curl http://$EC2_IP:3000/metrics

# Expected response from /
{
  "hostname": "...",
  "version": "...",
  "node": "v20.20.0",
  "project": "devops-session",
  "uptime": 123
}
```

### **Access Monitoring Services**

| Service | URL | Credentials |
|---------|-----|-------------|
| **App** | http://EC2_IP:3000 | None |
| **Health** | http://EC2_IP:3000/health | None |
| **Metrics** | http://EC2_IP:3000/metrics | None |
| **Prometheus** | http://EC2_IP:9090 | None |
| **Grafana** | http://EC2_IP:3001 | admin / GF_ADMIN_PASSWORD |

### **Verify All Services Running**

```bash
# SSH into EC2
ssh -i ~/.ssh/devops-practice.pem ubuntu@$EC2_IP

# Check Docker containers
cd /opt/devops-practice
docker compose ps

# Expected output:
# NAME                              IMAGE                         STATUS
# devops-practice-app-1             yourusername/devops-app:sha   Up (healthy)
# devops-practice-prometheus-1      prom/prometheus:v2.51.0       Up (healthy)
# devops-practice-grafana-1         grafana/grafana:10.4.0        Up (healthy)
# devops-practice-node-exporter-1   prom/node-exporter:v1.7.0     Up (healthy)
```

---

## 🔧 Troubleshooting Guide

### **Problem 1: Terraform Init Fails**

**Error**: `Error refreshing state: AccessDenied: Access Denied`

**Solution**:
```bash
# Check bucket exists
aws s3 ls

# Verify bucket permissions
aws s3api get-bucket-acl --bucket YOUR_BUCKET_NAME

# Ensure AWS credentials are configured
aws sts get-caller-identity
```

### **Problem 2: SSH Connection Timeout**

**Error**: `ssh: connect to host X.X.X.X port 22: Connection timed out`

**Solution**:
```bash
# Check security group
aws ec2 describe-security-groups \
  --group-ids $(terraform -chdir=terraform output -raw security_group_id) \
  --query 'SecurityGroups[0].IpPermissions'

# Your IP must be in SSH ingress rule (port 22)
# If not, update Terraform
terraform apply \
  -var="allowed_ssh_cidr=$(curl -s https://checkip.amazonaws.com)/32"

# Or temporarily open to all (NOT recommended for production)
aws ec2 authorize-security-group-ingress \
  --group-id YOUR_SG_ID \
  --protocol tcp --port 22 --cidr 0.0.0.0/0
```

### **Problem 3: Ansible Playbook Fails**

**Error**: `UNREACHABLE! => Failed to connect to the host via ssh`

**Solution**:
```bash
# Check EC2 is running
aws ec2 describe-instances \
  --instance-ids $(terraform -chdir=terraform output -raw ec2_instance_id) \
  --query 'Reservations[0].Instances[0].State.Name'

# Wait for cloud-init (2-3 minutes after EC2 creation)
sleep 120

# Test SSH manually
ssh -i ~/.ssh/devops-practice.pem ubuntu@EC2_IP

# Check inventory file
cat ansible/inventory.ini
```

### **Problem 4: Docker Compose Fails on EC2**

**Error**: `permission denied while trying to connect to the docker API`

**Solution**:
```bash
# SSH into EC2
ssh -i ~/.ssh/devops-practice.pem ubuntu@EC2_IP

# Check docker group membership
groups

# If docker not in list, add user
sudo usermod -aG docker $USER

# Logout and back in
exit
ssh -i ~/.ssh/devops-practice.pem ubuntu@EC2_IP

# Retry docker commands
docker ps
```

### **Problem 5: GitHub Actions Workflow Fails**

**Common Failure Points**:

#### **5a: "Terraform exited with code 3"**
**Fix**:
```bash
# Format Terraform files
cd terraform
terraform fmt
git add terraform/
git commit -m "fix: format terraform files"
git push
```

#### **5b: "couldn't resolve module/action 'community.docker'"**
**Fix**: Already fixed in repository - using `ansible.builtin.command` instead

#### **5c: "Error response from daemon: unauthorized: incorrect username or password"**
**Fix**:
1. Verify Docker Hub token has **Read & Write** permissions
2. Update GitHub secret:
   ```bash
   echo "YOUR_TOKEN" | gh secret set DOCKERHUB_TOKEN --body=-
   ```

#### **5d: "invalid reference format" for Docker image**
**Fix**: Ensure Docker Hub username doesn't have typos. Check the workflow environment variable:
```bash
gh secret list
```

### **Problem 6: Trivy Scan Blocks Pipeline**

**Error**: `CRITICAL: 2, HIGH: 5 vulnerabilities found`

**Solution Options**:
1. **Quick Fix**: Reduce severity threshold in workflow
2. **Better Fix**: Update base images/dependencies
3. **Temporary Bypass**: Change `exit-code: '1'` to `exit-code: '0'` in workflow

### **Problem 7: Health Check Fails**

**Error**: `Health check FAILED after 60s`

**Solution**:
```bash
# SSH into EC2
ssh -i ~/.ssh/devops-practice.pem ubuntu@EC2_IP

# Check app logs
cd /opt/devops-practice
docker compose logs app

# Check if app is responding
curl http://localhost:3000/health

# Restart if needed
docker compose restart app
```

---

## 📚 Common Issues & Solutions

### **Issue Matrix**

| Symptom | Likely Cause | Solution |
|---------|--------------|----------|
| Terraform init fails | AWS credentials wrong | Run `aws configure` |
| SSH timeout | Security group missing IP | Update `allowed_ssh_cidr` |
| Ansible unreachable | Wrong SSH key/permissions | Check `chmod 600 ~/.ssh/*.pem` |
| Docker push fails | Token has read-only perms | Create token with Read & Write |
| Workflow YAML error | Syntax/formatting issue | Use `yamllint` to validate |
| App not responding | Container crashed | Check `docker compose logs app` |
| Grafana not loading | Volume mount issue | Check volume paths in compose |
| Prometheus no data | Wrong scrape config | Verify `prometheus.yml` paths |

### **Getting Help**

1. **Check GitHub Actions Logs**:
   ```bash
   gh run view --log
   gh run view --log-failed
   ```

2. **Check EC2 Console Logs**:
   ```bash
   aws ec2 get-console-output \
     --instance-id $(terraform -chdir=terraform output -raw ec2_instance_id) \
     --output text
   ```

3. **Check Docker Logs on EC2**:
   ```bash
   ssh -i key.pem ubuntu@IP "cd /opt/devops-practice && docker compose logs"
   ```

---

## 🎯 Quick Reference Commands

### **AWS Operations**
```bash
# View EC2 info
aws ec2 describe-instances --instance-ids i-xxx

# View security group
aws ec2 describe-security-groups --group-ids sg-xxx

# Reboot instance
aws ec2 reboot-instances --instance-ids i-xxx
```

### **Terraform Operations**
```bash
cd terraform
terraform init
terraform plan -var="key_name=devops-practice" -var="ami_id=ami-xxx" -var="s3_bucket_name=bucket" -var="allowed_ssh_cidr=$(curl -s https://checkip.amazonaws.com)/32"
terraform apply -var="..."  # same vars
terraform output
terraform destroy -var="..."  # cleanup
```

### **Ansible Operations**
```bash
cd ansible
ansible-playbook -i inventory.ini playbook.yml
ansible-lint playbook.yml
ansible all -i inventory.ini -m ping
```

### **GitHub Actions**
```bash
gh run list
gh run view <RUN_ID>
gh run watch <RUN_ID>
gh run cancel <RUN_ID>
gh run rerun <RUN_ID>
```

### **Docker on EC2**
```bash
ssh -i key.pem ubuntu@IP
cd /opt/devops-practice
docker compose ps
docker compose logs -f app
docker compose restart app
docker compose down -v  # remove all
```

---

## 🧹 Cleanup (When Done)

### **Destroy Infrastructure**
```bash
# Destroy AWS resources
cd terraform
terraform destroy \
  -var="key_name=devops-practice" \
  -var="ami_id=$(aws ec2 describe-images --owners 099720109477 --region ap-southeast-1 --filters 'Name=name,Values=ubuntu/images/hvm-ssd/ubuntu-jammy-22.04-amd64-server-*' --query 'sort_by(Images,&CreationDate)[-1].ImageId' --output text)" \
  -var="s3_bucket_name=$BUCKET_NAME"

# Delete S3 bucket
aws s3 rm s3://$BUCKET_NAME --recursive
aws s3api delete-bucket --bucket $BUCKET_NAME

# Delete key pair
aws ec2 delete-key-pair --key-name devops-practice
```

### **Local Cleanup**
```bash
# Remove SSH key
rm ~/.ssh/devops-practice.pem

# Remove GitHub secrets
gh secret delete DOCKERHUB_USERNAME
gh secret delete DOCKERHUB_TOKEN
gh secret delete EC2_HOST
gh secret delete EC2_SSH_KEY
```

---

## 📞 Support

If you encounter issues not covered here:

1. Check GitHub Issues: https://github.com/rabbanuug/devops-session/issues
2. Review workflow logs in GitHub Actions
3. Check AWS documentation for service-specific issues
4. Review Docker, Terraform, and Ansible official docs

---

## ✅ Final Checklist

Before considering the project complete, verify:

- [ ] AWS credentials configured
- [ ] S3 bucket created and versioned
- [ ] EC2 key pair created with proper permissions
- [ ] Terraform initialized and applied successfully
- [ ] Ansible playbook ran without errors
- [ ] All 4 Docker containers running and healthy
- [ ] GitHub secrets configured (all 4)
- [ ] CI/CD pipeline passes (all 4 jobs green)
- [ ] App responds on EC2 public IP
- [ ] Prometheus scraping metrics
- [ ] Grafana dashboard auto-loaded
- [ ] Can access all services (app, Prometheus, Grafana)
- [ ] Made a code change and saw it auto-deploy

🎉 **Congratulations! You've successfully deployed a full-stack DevOps project with automated CI/CD!**
