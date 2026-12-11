import 'package:flutter/material.dart';

class TutorOnboardingOverviewScreen extends StatelessWidget {
  final String verificationStatus;
  final int completionPercentage;
  final List<String> missingItems;
  final VoidCallback onSubmitApplication;

  const TutorOnboardingOverviewScreen({
    super.key,
    required this.verificationStatus,
    required this.completionPercentage,
    required this.missingItems,
    required this.onSubmitApplication,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Tutor Onboarding')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: ListTile(
              title: Text('Verification Status: $verificationStatus'),
              subtitle: Text('Profile Completion: $completionPercentage%'),
            ),
          ),
          if (missingItems.isNotEmpty)
            Card(
              child: ListTile(
                title: const Text('Missing Requirements'),
                subtitle: Text(missingItems.join(', ')),
              ),
            ),
          const SizedBox(height: 16),
          FilledButton(
            onPressed: missingItems.isEmpty ? onSubmitApplication : null,
            child: const Text('Submit for Verification'),
          ),
        ],
      ),
    );
  }
}

class TutorVerificationStatusScreen extends StatelessWidget {
  final String verificationStatus;
  final String? additionalInfoRequested;

  const TutorVerificationStatusScreen({
    super.key,
    required this.verificationStatus,
    this.additionalInfoRequested,
  });

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Verification Status')),
      body: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Card(
              child: ListTile(
                title: Text(verificationStatus),
                subtitle: Text(additionalInfoRequested ?? 'No pending action required'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
