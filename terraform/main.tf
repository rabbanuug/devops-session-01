# ── Data sources ──────────────────────────────────────────────────────────────
data "aws_vpc" "default" {
  default = true
}

# ── Security group ─────────────────────────────────────────────────────────────
resource "aws_security_group" "app" {
  name        = "devops-practice-sg"
  description = "Security group for devops-practice EC2 instance"
  vpc_id      = data.aws_vpc.default.id

  # SSH — tighten allowed_ssh_cidr in production
  ingress {
    description = "SSH"
    from_port   = 22
    to_port     = 22
    protocol    = "tcp"
    cidr_blocks = [var.allowed_ssh_cidr]
  }

  # Application
  ingress {
    description = "Node.js app"
    from_port   = 3000
    to_port     = 3000
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  # Prometheus
  ingress {
    description = "Prometheus"
    from_port   = 9090
    to_port     = 9090
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  # Grafana
  ingress {
    description = "Grafana"
    from_port   = 3001
    to_port     = 3001
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  # Node Exporter
  ingress {
    description = "Node Exporter"
    from_port   = 9100
    to_port     = 9100
    protocol    = "tcp"
    cidr_blocks = ["0.0.0.0/0"]
  }

  egress {
    description = "Allow all outbound"
    from_port   = 0
    to_port     = 0
    protocol    = "-1"
    cidr_blocks = ["0.0.0.0/0"]
  }

  tags = {
    Name = "devops-practice-sg"
  }

  lifecycle {
    create_before_destroy = true
  }
}

# ── EC2 instance ───────────────────────────────────────────────────────────────
resource "aws_instance" "app" {
  ami                    = var.ami_id
  instance_type          = var.instance_type
  key_name               = var.key_name
  vpc_security_group_ids = [aws_security_group.app.id]

  # Root volume — GP3 for better baseline performance than GP2
  root_block_device {
    volume_type           = "gp3"
    volume_size           = 20
    delete_on_termination = true
    encrypted             = true
  }

  # Cloud-init: ensure apt cache is fresh and no stale locks on first boot
  user_data = <<-EOT
    #!/bin/bash
    set -euo pipefail
    apt-get update -qq
    apt-get install -y --no-install-recommends ca-certificates curl gnupg
  EOT

  tags = {
    Name = "devops-practice-server"
  }
}
