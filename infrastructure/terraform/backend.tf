terraform {
  required_version = ">= 1.7.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 5.40"
    }
  }

  # Remote state must be initialized per environment via -backend-config
  backend "s3" {
    encrypt        = true
    dynamodb_table = "edu-platform-terraform-locks"
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project     = "global-education-platform"
      Environment = var.environment
      ManagedBy   = "terraform"
    }
  }
}
