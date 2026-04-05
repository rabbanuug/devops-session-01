output "ec2_public_ip" {
  description = "Public IP of the EC2 instance — used to build Ansible inventory"
  value       = aws_instance.app.public_ip
}

output "ec2_instance_id" {
  description = "EC2 instance ID"
  value       = aws_instance.app.id
}

output "security_group_id" {
  description = "Security group ID"
  value       = aws_security_group.app.id
}
