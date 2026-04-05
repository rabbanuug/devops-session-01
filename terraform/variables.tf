variable "region" {
  description = "AWS region to deploy resources into"
  type        = string
  default     = "ap-southeast-1"
}

variable "instance_type" {
  description = "EC2 instance type"
  type        = string
  default     = "t3.micro"
}

variable "key_name" {
  description = "Name of the AWS EC2 key pair for SSH access"
  type        = string
}

variable "ami_id" {
  description = "AMI ID for the EC2 instance (Ubuntu 22.04 LTS recommended)"
  type        = string
  # Find latest Ubuntu 22.04 AMI:
  # aws ec2 describe-images --owners 099720109477 \
  #   --filters 'Name=name,Values=ubuntu/images/hvm-ssd/ubuntu-jammy-22.04-amd64-server-*' \
  #   --query 'sort_by(Images,&CreationDate)[-1].ImageId' --output text
}

variable "s3_bucket_name" {
  description = "S3 bucket name for Terraform remote state storage"
  type        = string
}

variable "allowed_ssh_cidr" {
  description = "CIDR block allowed to SSH into the EC2 instance. Restrict to your IP."
  type        = string
  default     = "103.166.153.177/32" # Updated to current IP
}
