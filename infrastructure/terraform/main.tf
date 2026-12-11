locals {
  name_prefix = "edu-${var.environment}"
}

module "network" {
  source      = "./modules/network"
  name_prefix = local.name_prefix
  vpc_cidr    = var.vpc_cidr
  single_nat  = var.environment != "prod"
}

module "database" {
  source                = "./modules/database"
  name_prefix           = local.name_prefix
  vpc_id                = module.network.vpc_id
  private_subnet_ids    = module.network.data_subnet_ids
  app_security_group_id = module.network.app_security_group_id
  instance_class        = var.db_instance_class
  multi_az              = var.db_multi_az
  backup_retention_days = var.db_backup_retention_days
  deletion_protection   = var.environment == "prod"
}

module "cache_storage" {
  source                = "./modules/cache_storage"
  name_prefix           = local.name_prefix
  environment           = var.environment
  vpc_id                = module.network.vpc_id
  private_subnet_ids    = module.network.data_subnet_ids
  app_security_group_id = module.network.app_security_group_id
  redis_node_type       = var.redis_node_type
}

resource "aws_ecs_cluster" "main" {
  name = "${local.name_prefix}-cluster"

  setting {
    name  = "containerInsights"
    value = var.environment == "prod" || var.environment == "staging" ? "enabled" : "disabled"
  }
}

resource "aws_ecr_repository" "services" {
  for_each             = toset(["api", "ai-engine", "background-workers", "web"])
  name                 = "${local.name_prefix}/${each.key}"
  image_tag_mutability = "IMMUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }
}

resource "aws_budgets_budget" "monthly" {
  name         = "${local.name_prefix}-monthly-budget"
  budget_type  = "COST"
  limit_amount = tostring(var.monthly_budget_usd)
  limit_unit   = "USD"
  time_unit    = "MONTHLY"
}
