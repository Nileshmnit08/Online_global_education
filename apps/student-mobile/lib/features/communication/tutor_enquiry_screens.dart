import 'package:flutter/material.dart';

class EnquiryThreadSummary {
  final String id;
  final String category;
  final String status;
  final String preview;

  const EnquiryThreadSummary({
    required this.id,
    required this.category,
    required this.status,
    required this.preview,
  });
}

class MyEnquiriesScreen extends StatelessWidget {
  final List<EnquiryThreadSummary> enquiries;
  final ValueChanged<EnquiryThreadSummary> onOpenConversation;

  const MyEnquiriesScreen({
    super.key,
    required this.enquiries,
    required this.onOpenConversation,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My Enquiries')),
      body: ListView.builder(
        padding: const EdgeInsets.all(16),
        itemCount: enquiries.length,
        itemBuilder: (context, index) {
          final e = enquiries[index];
          return Card(
            child: ListTile(
              title: Text(e.category),
              subtitle: Text(e.preview),
              trailing: Chip(label: Text(e.status)),
              onTap: () => onOpenConversation(e),
            ),
          );
        },
      ),
    );
  }
}
