import 'package:flutter/material.dart';

class StudentAnalyticsScreen extends StatelessWidget {
  final Map<String, dynamic> overview;
  final List<Map<String, dynamic>> recommendations;

  const StudentAnalyticsScreen({
    super.key,
    required this.overview,
    required this.recommendations,
  });

  @override
  Widget build(BuildContext context) {
    final hasData = overview['hasSufficientData'] == true;
    final overallScore = overview['overallPerformanceScore'];
    final coursePct = overview['courseCompletionPercentage'];

    return Scaffold(
      appBar: AppBar(title: const Text('Learning Analytics')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Overall Performance', style: Theme.of(context).textTheme.titleMedium),
                  const SizedBox(height: 8),
                  Text(
                    hasData && overallScore != null ? '$overallScore%' : 'Insufficient Data',
                    style: Theme.of(context).textTheme.headlineMedium,
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Course Completion: ${coursePct != null ? "$coursePct%" : "N/A"} • Active Days: ${overview['activeLearningDays'] ?? 0}',
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          Text('Recommended Next Actions', style: Theme.of(context).textTheme.titleMedium),
          const SizedBox(height: 8),
          if (recommendations.isEmpty)
            const Text('No pending recommendations.')
          else
            ...recommendations.map(
              (rec) => Card(
                child: ListTile(
                  title: Text((rec['title'] ?? '') as String),
                  subtitle: Text('${rec['description']}\nWhy: ${rec['reason']}'),
                  isThreeLine: true,
                  trailing: Chip(label: Text((rec['priority'] ?? 'MEDIUM') as String)),
                ),
              ),
            ),
        ],
      ),
    );
  }
}
