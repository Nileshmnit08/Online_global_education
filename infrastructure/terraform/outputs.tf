output "vpc_id" {
  value = module.network.vpc_id
}

output "ecs_cluster_name" {
  value = aws_ecs_cluster.main.name
}

output "rds_endpoint" {
  value     = module.database.endpoint
  sensitive = true
}

output "s3_media_bucket" {
  value = module.cache_storage.media_bucket_name
}
