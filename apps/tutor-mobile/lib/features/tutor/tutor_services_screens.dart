import 'package:flutter/material.dart';

class TutorServiceSummary {
  final String id;
  final String title;
  final String serviceType;
  final String publicationStatus;

  const TutorServiceSummary({
    required this.id,
    required this.title,
    required this.serviceType,
    required this.publicationStatus,
  });
}

class MyTeachingServicesScreen extends StatelessWidget {
  final List<TutorServiceSummary> services;
  final VoidCallback onCreateService;

  const MyTeachingServicesScreen({
    super.key,
    required this.services,
    required this.onCreateService,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My Teaching Services')),
      floatingActionButton: FloatingActionButton(
        onPressed: onCreateService,
        child: const Icon(Icons.add),
      ),
      body: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: services.length,
        itemBuilder: (context, index) {
          final s = services[index];
          return Card(
            child: ListTile(
              title: Text(s.title),
              subtitle: Text(s.serviceType),
              trailing: Chip(label: Text(s.publicationStatus)),
            ),
          );
        },
      ),
    );
  }
}
