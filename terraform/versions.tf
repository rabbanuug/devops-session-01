terraform {
  required_version = ">= 1.7.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.40"
    }
  }

  backend "s3" {
    # Values populated via -backend-config or terraform init flags.
    # Do not hardcode bucket/region here — keep this file environment-agnostic.
    key     = "devops-practice/terraform.tfstate"
    encrypt = true
    # bucket and region passed at init time:
    # terraform init -backend-config="bucket=<name>" -backend-config="region=<region>"
  }
}

provider "aws" {
  region = var.region

  default_tags {
    tags = {
      Project     = "devops-practice"
      ManagedBy   = "terraform"
      Environment = "dev"
    }
  }
}
