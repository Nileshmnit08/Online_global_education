variable "aws_region" {
  type        = string
  description = "Primary AWS region"
  default     = "ap-south-1"
}

variable "environment" {
  type        = string
  description = "Deployment environment (dev, testing, staging, prod)"
  validation {
    condition     = contains(["dev", "testing", "staging", "prod"], var.environment)
    error_message = "Environment must be one of: dev, testing, staging, prod."
  }
}

variable "vpc_cidr" {
  type    = string
  default = "10.20.0.0/16"
}

variable "db_instance_class" {
  type    = string
  default = "db.t4g.micro"
}

variable "db_multi_az" {
  type    = bool
  default = false
}

variable "db_backup_retention_days" {
  type    = number
  default = 7
}

variable "redis_node_type" {
  type    = string
  default = "cache.t4g.micro"
}

variable "monthly_budget_usd" {
  type    = number
  default = 150
}
