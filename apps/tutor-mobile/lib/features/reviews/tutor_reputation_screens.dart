import 'package:flutter/material.dart';

class TutorReputationDashboardScreen extends StatelessWidget {
  final double? averageRating;
  final int totalPublishedReviews;
  final List<String> recentExcerpts;

  const TutorReputationDashboardScreen({
    super.key,
    required this.averageRating,
    required this.totalPublishedReviews,
    required this.recentExcerpts,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Reputation Dashboard')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: ListTile(
              title: Text(
                totalPublishedReviews > 0 && averageRating != null
                    ? '${averageRating!.toStringAsFixed(2)} ★'
                    : 'No ratings yet',
              ),
              subtitle: Text('$totalPublishedReviews published reviews'),
            ),
          ),
          ...recentExcerpts.map((e) => Card(child: ListTile(title: Text(e)))),
        ],
      ),
    );
  }
}
